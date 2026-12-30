import Foundation
import Security
import CryptoKit

private actor OpenBotWrites {
    static let shared=OpenBotWrites()
    private let secret=SymmetricKey(size:.bits256)
    private var pending=[Data:(String,Date)]()
    func begin(_ token:String,_ url:String,_ payload:Data)->(Data,String) {
        let now=Date()
        pending=pending.filter{$0.value.1 > now}
        let data=Data(token.utf8)+Data([0])+Data(url.utf8)+Data([0])+payload
        let id=Data(HMAC<SHA256>.authenticationCode(for:data,using:secret))
        if let old=pending[id]{return (id,old.0)}
        let key=UUID().uuidString
        pending[id]=(key,now.addingTimeInterval(86400))
        return (id,key)
    }
    func finish(_ item:(Data,String)){
        if pending[item.0]?.0==item.1 {pending[item.0]=nil}
    }
}

enum Endpoint: String, Codable {
    case vos = "ViviBot · VOS", openBot = "OpenBot", zen = "OpenCode", mesh = "Token Mesh"
    var initial: String {
        switch self {
        case .openBot: "https://api.open.bot"
        case .mesh: "https://token.ictrek.com"
        case .zen: "https://opencode.ai"
        default: ""
        }
    }
    var targetLabel: String {
        switch self {
        case .openBot: "Conversation ID"
        case .mesh, .zen: "Model ID"
        case .vos: "Bot"
        }
    }
}

struct Connection: Codable {
    var origin: String
    var target = ""
    var org = ""
    var botId = ""
    var token = ""
    init(_ engine: Endpoint) {
        origin = engine.initial

        if engine == .zen { target = "big-pickle" }
    }
    static func key(_ engine: Endpoint) -> [String:Any] {
        [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"com.vivibit.vivibot",
         kSecAttrAccount as String:engine.rawValue]
    }
    static func load(_ engine: Endpoint) -> Connection? {
        var query = key(engine)
        query[kSecReturnData as String] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return try? JSONDecoder().decode(Connection.self,from:data)
    }
    func check(_ engine: Endpoint) throws {
        guard let url = URLComponents(string:origin), url.scheme=="https", url.host?.isEmpty==false,
              url.user==nil, url.password==nil, url.query==nil, url.fragment==nil,
              url.path.isEmpty, !token.isEmpty, !token.contains(where:{$0.isWhitespace}),
              ![.zen,.mesh].contains(engine) || origin==engine.initial,
              engine == .vos || ([.zen,.mesh].contains(engine) ? !target.isEmpty && target.count <= 500 : Self.valid(target)),
              engine != .openBot || (Self.valid(org) && (botId.isEmpty || (Self.valid(botId) && botId.count <= 200))) else { throw Failure.invalid }
    }
    static func valid(_ id: String) -> Bool {
        !id.isEmpty && id != "." && id != ".." && id.count <= 500 && id.allSatisfy { $0.isLetter || $0.isNumber || "-_:.@".contains($0) }
    }
    func store(_ engine: Endpoint) throws {
        try check(engine)
        var query = Self.key(engine)
        let changes = [kSecValueData as String:try JSONEncoder().encode(self)]
        let status = SecItemUpdate(query as CFDictionary, changes as CFDictionary)
        if status == errSecItemNotFound {
            query[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            query[kSecValueData as String] = changes[kSecValueData as String]
            guard SecItemAdd(query as CFDictionary,nil)==errSecSuccess else {throw Failure.storage}
        } else if status != errSecSuccess { throw Failure.storage }
    }
}

enum Failure: Error { case invalid, storage, queueTimeout, http(Int), unavailable, expired, unknown }
final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}
struct Line: Identifiable {
    let id = UUID()
    let mine: Bool
    let text: String
}
struct Client {
    typealias Object = [String:Any]
    let engine: Endpoint
    let config: Connection
    static let session = URLSession(configuration:.ephemeral,delegate:NoRedirect(),delegateQueue:nil)
    var transport:URLSession = Client.session
    func call(_ path:String,_ body:Object? = nil, publicRequest:Bool = false, progress:(@MainActor (String)->Void)? = nil) async throws -> Object {
        try config.check(engine)
        guard let url = URL(string:config.origin+path) else {throw Failure.invalid}
        var request = URLRequest(url:url,timeoutInterval:60)
        if !publicRequest {request.setValue("Bearer "+config.token,forHTTPHeaderField:"Authorization")}
        var write:(Data,String)?
        if let body {
            request.httpMethod="POST"
            request.setValue("application/json",forHTTPHeaderField:"Content-Type")
            let payload=try JSONSerialization.data(withJSONObject:body,options:.sortedKeys)
            request.httpBody=payload
            if engine == .openBot {
                write=await OpenBotWrites.shared.begin(config.token,url.absoluteString,payload)
                request.setValue(write?.1,forHTTPHeaderField:"Idempotency-Key")
            }
        }
        let (bytes,response)=try await transport.bytes(for:request)
        guard let http=response as? HTTPURLResponse else {throw Failure.unknown}
        if engine == .vos, path == Self.scheduler+"v1/chat/completions", http.statusCode == 429 {
            var detail=Data()
            for try await byte in bytes {
                if detail.count >= 16384 {break}
                detail.append(byte)
            }
            if let json=try? JSONSerialization.jsonObject(with:detail) as? Object,
               ((json["error"] as? Object)?["code"] as? String ?? json["code"] as? String) == "QUEUE_TIMEOUT" {
                throw Failure.queueTimeout
            }
        }
        guard (200..<300).contains(http.statusCode) else {throw Failure.http(http.statusCode)}
        let limit=path.hasSuffix("/content") ? 9*1024*1024 : 4_000_000
        if body?["stream"] as? Bool == true && http.mimeType == "text/event-stream" {
            var reply="", count=0, finished=false
            var last=Date.distantPast
            for try await line in bytes.lines {
                try Task.checkCancellation()
                count += line.utf8.count
                guard count <= limit else {throw Failure.invalid}
                guard line.hasPrefix("data:") else {continue}
                let raw=line.dropFirst(5).trimmingCharacters(in:.whitespaces)
                if raw=="[DONE]" {finished=true;break}
                if raw.isEmpty {continue}
                guard let frame=try JSONSerialization.jsonObject(with:Data(raw.utf8)) as? Object,
                      frame["error"] == nil else {throw Failure.unknown}
                guard let choice=(frame["choices"] as? [Object])?.first else {continue}
                if choice["finish_reason"] is String {finished=true}
                if let part=(choice["delta"] as? Object)?["content"] as? String,!part.isEmpty {
                    reply+=part
                    if Date().timeIntervalSince(last) >= 0.06 {
                        await progress?(reply)
                        last=Date()
                    }
                }
            }
            guard finished,!reply.isEmpty else {throw Failure.unknown}
            return ["choices":[["message":["content":reply]]]]
        }
        var data=Data()
        for try await byte in bytes {
            guard data.count < limit else {throw Failure.invalid}
            data.append(byte)
        }
        guard let value=try JSONSerialization.jsonObject(with:data) as? Object else {throw Failure.unknown}
        if let write {await OpenBotWrites.shared.finish(write)}
        return value
    }
    var modelBase:String { engine == .mesh ? "/v1" : "/inference/openai/v1" }
    func availableModels() async throws -> [String] {
        guard engine == .mesh || engine == .zen else {throw Failure.invalid}
        var query = config
        query.target = "catalogue"
        let catalog = try await Client(engine:engine,config:query,transport:transport).call(modelBase+"/models",publicRequest:engine == .zen)
        guard let rows = catalog["data"] as? [Object] else {throw Failure.unknown}
        return rows.compactMap { row in
            guard let id=row["id"] as? String, !id.isEmpty, id.count <= 500 else {return nil}
            if engine == .mesh {
                return row["status"] as? String == "active" && (row["protocols"] as? [String])?.contains("openai.chat") == true ? id : nil
            }
            guard let api=(row["api"] as? Object)?["chat-completions"], !(api is NSNull),
                  let cost=(row["cost"] as? Object)?["text"] as? Object,
                  (cost["input"] as? Object)?["price"] as? Double==0,
                  (cost["output"] as? Object)?["price"] as? Double==0 else {return nil}
            return id
        }
    }
    func send(_ text:String, lines:[Line], previous:String?, progress:(@MainActor (String)->Void)? = nil) async throws -> (String,String?) {
        let target=config.target
        let start:Object
        let base:String
        switch engine {
        case .mesh, .zen:
            base=modelBase
            guard try await availableModels().contains(target) else {throw Failure.unavailable}
            let messages=lines.suffix(11).map{["role":$0.mine ? "user":"assistant","content":$0.text]}
            let data=try await call(base+"/chat/completions",["model":target,"messages":messages,"stream":true],progress:progress)
            guard let msg=(data["choices"] as? [Object])?.first?["message"] as? Object,let reply=msg["content"] as? String else {throw Failure.unknown}
            return (reply,nil)
        case .openBot:
            base="/api/v2/organizations/"+config.org+"/conversations/"+target+"/messages"
            let messageId = UUID().uuidString
            var body = ["id":messageId,"text":text]
            if !config.botId.isEmpty { body["botId"] = config.botId }
            let receipt = try await call(base,body)
            guard (receipt["id"] as? String == messageId) || (receipt["id"] == nil && receipt["queued"] is Bool) else { throw Failure.unknown }
            start = ["id":messageId]
        case .vos:
            if target.hasPrefix("scheduler/") {
                guard try await vosOptions()[target] != nil else {throw Failure.unavailable}
                let messages=lines.suffix(11).map{["role":$0.mine ? "user":"assistant","content":$0.text]}
                let result=try await call(Self.scheduler+"v1/chat/completions",["model":String(target.dropFirst(10)),"messages":messages,"stream":true,"max_tokens":2048],progress:progress)
                guard let message=(result["choices"] as? [Object])?.first?["message"] as? Object,
                      let reply=message["content"] as? String,!reply.isEmpty else {throw Failure.unknown}
                return (reply,nil)
            }
            base="/app/com.ictrek.vivibot/api/tasks"
            start=try await call(base,["text":text,"device":target,"requestId":UUID().uuidString])
        }
        guard let id=start["id"] as? String,Connection.valid(id) else {throw Failure.unknown}
        let interval = engine == .vos ? 500 : 2000
        for _ in 0..<(300000 / interval) {
            try await Task.sleep(for:.milliseconds(interval))
            switch engine {
            case .openBot:
                let data=try await call(base+"?after="+id+(config.botId.isEmpty ? "" : "&botId="+config.botId))
                guard let rows=data["messages"] as? [Object], data["nextCursor"] as? String == nil else { throw Failure.unknown }
                let replies=rows.reversed().prefix { $0["role"] as? String == "bot" }
                if !rows.isEmpty && replies.isEmpty { throw Failure.unknown }
                if replies.contains(where:{$0["status"] as? String=="failed"}) {throw Failure.unknown}
                let partial=replies.compactMap{$0["text"] as? String}.joined(separator:"\n")
                if !partial.isEmpty {await progress?(partial)}
                if !replies.isEmpty && replies.allSatisfy({$0["status"] as? String=="completed"}) {
                    return (replies.compactMap{$0["text"] as? String}.joined(separator:"\n"),nil)
                }
            default:
                let row=try await call(base+"/"+id)
                switch row["status"] as? String {
                case "working":
                    if let output=row["output"] as? String,!output.isEmpty {await progress?(output)}
                case "completed","needs_input":
                    let result=[row["output"],row["question"]].compactMap{$0 as? String}.joined(separator:"\n")
                    if !result.isEmpty {return (result,id)}
                    throw Failure.unknown
                case "failed","cancelled","unknown":throw Failure.unknown
                default:continue
                }
            }
        }
        throw Failure.expired
    }
}

extension Client {
    static let scheduler="/api/com.ictrek.v-scheduler/"
    static func login(origin:String, username:String, password:String) async throws -> Connection {
        guard !username.isEmpty,!password.isEmpty else {throw Failure.invalid}
        var c=Connection(.vos)
        c.origin=origin;c.token="login"
        let result=try await Client(engine:.vos,config:c).call("/v1000/user/login",
            ["username":username,"password":password,"application":"nas"],publicRequest:true)
        guard let data=result["data"] as? Object,let access=data["access_token"] as? String,!access.isEmpty else {throw Failure.invalid}
        c.token=access
        try c.check(.vos)
        return c
    }
    func vosOptions() async throws -> [String:String] {
        var choices=[String:String]()
        let status=try? await call("/app/com.ictrek.vivibot/api/status")
        for link in status?["links"] as? [Object] ?? [] {
            guard let engine=link["engine"] as? String,let target=link["target"] as? String,
                  let name=["OpenBot":"OpenBot","Mesh":"Token Mesh","Zen":"OpenCode"][engine] else {continue}
            choices[engine]=name+" · "+target
        }
        if !config.token.hasPrefix("vb_") {
            let catalog=try? await call(Self.scheduler+"api/v1/models")
            let payload=catalog?["data"] as? Object ?? catalog
            for model in payload?["models"] as? [Object] ?? catalog?["data"] as? [Object] ?? [] {
                guard model["kind"] as? String=="chat",let id=model["qualified"] as? String,!id.isEmpty,
                      let endpoints=model["endpoints"] as? [String],endpoints.contains("chat_completions"),
                      !endpoints.contains("ocr"),!id.lowercased().contains("ocr") else {continue}
                choices["scheduler/"+id]="V-Scheduler · "+id
            }
        }
        guard !choices.isEmpty else {throw Failure.unavailable}
        return choices
    }
}

// CopilotKit/OpenBot v2, upstream/openbot/api/openapi/{computers,conversations}.yaml.
// Status is scoped to this caller and Bot. Never enumerate other people's seats or wake a machine.
extension Client {
    enum ComputerState:String { case absent, starting, ready, unreachable, failed, unknown }

    func computerState() async throws -> ComputerState {
        guard engine == .openBot, !config.botId.isEmpty else {throw Failure.invalid}
        let response=try await call("/api/v2/organizations/"+config.org+"/computers/"+config.botId)
        guard response["botId"] as? String == config.botId, let state=response["state"] as? String else {throw Failure.unknown}
        return ComputerState(rawValue:state) ?? .unknown
    }

    func recentMessages() async throws -> [Line] {
        guard engine == .openBot else {throw Failure.invalid}
        let path="/api/v2/organizations/"+config.org+"/conversations/"+config.target+"/messages"
        let page=try await call(path+(config.botId.isEmpty ? "" : "?botId="+config.botId))
        guard let rows=page["messages"] as? [Object] else {throw Failure.unknown}
        return Self.transcript(rows)
    }

    static func transcript(_ rows:[Object]) -> [Line] {
        rows.reversed().compactMap { row in
            guard let role=row["role"] as? String, ["person","bot"].contains(role),
                  row["status"] as? String=="completed",let text=row["text"] as? String,!text.isEmpty else {return nil}
            // A group can have several people. Do not claim every person's message as our own.
            return Line(mine:false,text:role=="person" ? (Locale.preferredLanguages.first?.hasPrefix("zh")==true ? "参与者" : "Participant") + " · " + text : text)
        }
    }
}

extension Client {
    func openBotPages(_ resource:String, key:String) async throws -> [Object] {
        var result=[Object](), cursor="", seen=Set<String>()
        repeat {
            guard seen.insert(cursor).inserted, seen.count<=100 else {throw Failure.invalid}
            let query=cursor.isEmpty ? "" : "?cursor="+(cursor.addingPercentEncoding(withAllowedCharacters:.alphanumerics) ?? "")
            let page=try await call("/api/v2/organizations/"+config.org+"/"+resource+query)
            guard let rows=page[key] as? [Object] else {throw Failure.invalid}
            result += rows
            cursor=page["nextCursor"] as? String ?? ""
        } while !cursor.isEmpty
        if key=="bots" {result.sort{ $0["pinned"] as? Bool==true && $1["pinned"] as? Bool != true }}
        return result
    }

    func workspaceAction(_ command:String,id:String) async throws -> Object {
        guard engine == .openBot, Connection.valid(id) else{throw Failure.invalid}
        let root="/api/v2/organizations/"+config.org+"/"
        switch command {
        case "content":
            let res=try await call(root+"artifacts/"+id+"/content")
            guard res["artifactId"] as? String == id, let data=res["content"] as? Object else{throw Failure.invalid}
            return data
        case "pin","unpin":
            return try await call(root+"bots/"+id+"/"+command,[:])
        case "deny","allow_once","allow_conversation","allow_always","handled":
            let res=try await call(root+"people/me/approvals/"+id+"/decide",["decision":command])
            guard res["id"] as? String==id,res["decision"] as? String==command else{throw Failure.invalid}
            return res
        default:throw Failure.invalid
        }
    }
}

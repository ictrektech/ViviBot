import AuthenticationServices
import CryptoKit
import SwiftUI

private func encoded(_ data:Data)->String {
    data.base64EncodedString().replacingOccurrences(of:"+",with:"-").replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
}

@MainActor final class ConsoleLogin:NSObject,ASWebAuthenticationPresentationContextProviding,ObservableObject {
    private var browser:ASWebAuthenticationSession?
    private var access=""
    private let issuer="https://console.ictrek.com"
    private let client="com.vivibit.vivibot"
    @Published var rows=[String]()
    @Published var working=false
    @Published var notice=""
    var connected:Bool { !access.isEmpty }
    func presentationAnchor(for session:ASWebAuthenticationSession)->ASPresentationAnchor {
        UIApplication.shared.connectedScenes.compactMap{($0 as? UIWindowScene)?.keyWindow}.first!
    }
    func clear(){access="";rows=[];notice=""}
    private func token() async throws -> String {
        let verifier=encoded(Data((0..<32).map{_ in UInt8.random(in:0...255)}))
        let state=UUID().uuidString
        let callback=client+"://oauth/callback"
        var auth=URLComponents(string:issuer+"/oauth/authorize")!
        auth.queryItems=["response_type":"code","redirect_uri":callback,"client_id":client,"state":state,
                         "scope":"directory.read","nonce":UUID().uuidString,"code_challenge_method":"S256",
                         "code_challenge":encoded(Data(SHA256.hash(data:Data(verifier.utf8))))].map{URLQueryItem(name:$0.key,value:$0.value)}
        guard let url=auth.url else {throw Failure.invalid}
        let result:URL = try await withCheckedThrowingContinuation{ continuation in
            let session=ASWebAuthenticationSession(url:url,callbackURLScheme:client){url,error in
                if let url {continuation.resume(returning:url)}
                else {continuation.resume(throwing:error ?? Failure.invalid)}
            }
            browser=session
            session.presentationContextProvider=self
            if !session.start(){continuation.resume(throwing:Failure.unavailable)}
        }
        guard result.scheme==client,result.host=="oauth",result.path=="/callback",
              let items=URLComponents(url:result,resolvingAgainstBaseURL:false)?.queryItems,
              items.first(where:{$0.name=="state"})?.value==state,
              let code=items.first(where:{$0.name=="code"})?.value else {throw Failure.invalid}
        var req=URLRequest(url:URL(string:issuer+"/oauth/token")!,timeoutInterval:15)
        req.httpMethod="POST"
        req.setValue("application/x-www-form-urlencoded",forHTTPHeaderField:"Content-Type")
        var form=URLComponents()
        form.queryItems=["client_id":client,"redirect_uri":callback,"grant_type":"authorization_code","code":code,"code_verifier":verifier].map{URLQueryItem(name:$0.key,value:$0.value)}
        req.httpBody=form.percentEncodedQuery?.replacingOccurrences(of:"+",with:"%2B").data(using:.utf8)
        let (data,response)=try await Client.session.data(for:req)
        guard (response as? HTTPURLResponse)?.statusCode==200,
              let dict=try JSONSerialization.jsonObject(with:data) as? [String:Any],
              let bearer=dict["access_token"] as? String,!bearer.isEmpty else {throw Failure.invalid}
        return bearer
    }
    func refresh() async {
        guard !working else{return}
        working=true
        defer{working=false;browser=nil}
        rows=[];notice=""
        do {
            if !connected {access=try await token()}
            var c=Connection(.vos)
            c.origin=issuer;c.token=access
            rows=try await Client(engine:.vos,config:c).directoryRows(console:true)
            if rows.isEmpty {notice=t("No linked devices","没有已绑定设备")}
        } catch {clear();notice=t("Console unavailable. Open the web directory or try again.","Console 暂不可用，可打开网页目录或重试。")}
    }
}

extension Client {
    func directoryRows(console:Bool) async throws -> [String] {
        var cursor="",seen=Set<String>(),rows=[String]()
        let base=console ? "/api/v1/vivi/devices" : "/api/v2/organizations/"+config.org+"/people/me/connections"
        let clock=ISO8601DateFormatter()
        let precise=ISO8601DateFormatter()
        precise.formatOptions=[.withInternetDateTime,.withFractionalSeconds]
        func date(_ value:Any?)->Date? {
            guard let text=value as? String else{return nil}
            return precise.date(from:text) ?? clock.date(from:text)
        }
        repeat {
            guard seen.insert(cursor).inserted,seen.count<=100 else {throw Failure.invalid}
            let suffix=cursor.addingPercentEncoding(withAllowedCharacters:.alphanumerics) ?? ""
            let page=try await call(base+"?limit=50"+(cursor.isEmpty ? "" : "&cursor="+suffix))
            guard let items=page[console ? "devices":"connections"] as? [Object] else {throw Failure.invalid}
            for item in items {
                if console {
                    guard let name=item["displayName"] as? String,let instances=item["instances"] as? [Object] else {throw Failure.invalid}
                    var line=name+" · "+(item["online"] as? Bool == true ? t("Online","在线"):t("Offline","离线"))
                    for instance in instances {
                        let live=(date(instance["leaseExpiresAt"]) ?? .distantPast) > (date(page["serverTime"]) ?? .distantFuture)
                        line+="\n"+(instance["app"] as? String ?? "—")+" · "+(live ? (instance["state"] as? String ?? "unknown"):"offline")
                    }
                    rows.append(line)
                } else {
                    guard let app=item["appId"] as? String,let revoked=item["revoked"] as? Bool else {throw Failure.invalid}
                    rows.append(app+" · "+(revoked ? t("Revoked","已撤销"):t("Connected","已连接")))
                }
            }
            cursor=page["nextCursor"] as? String ?? ""
        } while !cursor.isEmpty
        return rows
    }
}

struct DirectorySection:View {
    @StateObject private var account=ConsoleLogin()
    var body:some View {
        Section("Console"){
            Button(account.connected ? t("Refresh devices","刷新设备"):t("Sign in to see devices","登录查看设备")){Task{await account.refresh()}}
            if account.working {ProgressView()}
            if !account.notice.isEmpty {Text(account.notice).font(.footnote)}
            ForEach(account.rows.indices,id:\.self){i in Text(account.rows[i])}
            if account.connected {Button(t("Sign out","退出登录")){account.clear()}}
        }.disabled(account.working)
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
        return result
    }
}

struct ServiceList:View {
    let config:Connection
    @Binding var selection:Connection
    @State private var chats=[Client.Object]()
    @State private var apps=[Client.Object]()
    @State private var connected=Set<String>()
    @State private var busy=false
    @State private var notice=""
    @State private var pending=""
    @Environment(\.openURL) private var openURL
    private var client:Client {
        var c=config
        c.target="list";c.botId=""
        return Client(engine:.openBot,config:c)
    }
    func perform(_ action:String, id:String="") {
        guard !busy else {return}
        busy=true;notice=""
        Task {
            defer {busy=false}
            do {
                if action=="chats" {
                    chats=[]
                    chats=try await client.openBotPages("conversations",key:"conversations").filter{
                        $0["active"] as? Bool != false && Connection.valid($0["id"] as? String ?? "")
                    }
                    if chats.isEmpty {notice=t("No active conversations","没有进行中的对话")}
                    return
                }
                if !id.isEmpty {
                    guard Connection.valid(id), ["connect","confirm"].contains(action) else {throw Failure.invalid}
                    let path="/api/v2/organizations/"+config.org+"/people/me/connections/"+id+"/"+action
                    let response=try await client.call(path,action=="connect" ? ["returnTo":"connections"]:[:])
                    if response["next"] as? String=="consent" {
                        guard let raw=response["authorizationUrl"] as? String, let url=URL(string:raw),
                              url.scheme=="https",url.host != nil,url.user==nil,url.password==nil else {throw Failure.invalid}
                        pending=id;openURL(url);return
                    }
                    if response["next"] as? String=="form" {notice=t("Complete setup in OpenBot.","请在 OpenBot 中完成配置。");return}
                }
                connected=[];apps=[]
                let rows=try await client.openBotPages("people/me/connections",key:"connections")
                connected=Set(rows.compactMap{$0["revoked"] as? Bool == false ? $0["appId"] as? String : nil})
                apps=try await client.openBotPages("apps",key:"apps").filter{Connection.valid($0["id"] as? String ?? "")}
                if connected.contains(pending){pending=""}
                if apps.isEmpty {notice=t("No apps available","此组织暂无可用连接器")}
            } catch {notice=t("Couldn’t verify access. Check the organization, key and permissions, then retry.","无法验证访问权限，请检查组织、密钥和授权后重试。")}
        }
    }
    var body:some View {
        Group {
            Button(t("Choose an OpenBot conversation","选择 OpenBot 对话")){perform("chats")}
            ForEach(chats.indices,id:\.self){ i in
                let row=chats[i]
                let id=row["id"] as? String ?? ""
                Button {
                    selection.target=id
                    let bots=row["botIds"] as? [String] ?? []
                    selection.botId=bots.count==1 ? bots[0] : ""
                } label:{
                    Label(row["name"] as? String ?? id,systemImage:selection.target==id ? "checkmark.circle.fill":"bubble.left")
                }
            }
            Button(t("Refresh connectors","刷新连接器")){perform("list")}
            ForEach(apps.indices,id:\.self){ i in
                let app=apps[i]
                let id=app["id"] as? String ?? ""
                HStack {
                    Text(app["title"] as? String ?? id)
                    Spacer()
                    if connected.contains(id){Label(t("Connected","已连接"),systemImage:"checkmark.circle").foregroundStyle(.green)}
                    else if app["sharedOnly"] as? Bool == true {Text(t("Organization only","仅组织管理"))}
                    else if pending==id {Button(t("Check authorization","检查授权")){perform("confirm",id:id)}}
                    else {Button(t("Connect","连接")){perform("connect",id:id)}}
                }
            }
            if busy {ProgressView()}
            if !notice.isEmpty {Text(notice).font(.footnote)}
        }.disabled(busy || config.org.isEmpty || config.token.isEmpty)
        if config.origin==Endpoint.openBot.initial {
            Link(t("Manage access in OpenBot","在 OpenBot 管理授权"),destination:URL(string:"https://my.open.bot/connections")!)
        }
    }
}

import AuthenticationServices
import CryptoKit
import SwiftUI

private func encoded(_ data:Data)->String {
    data.base64EncodedString().replacingOccurrences(of:"+",with:"-").replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
}

@MainActor final class ConsoleLogin:NSObject,ASWebAuthenticationPresentationContextProviding,ObservableObject {
    private var browser:ASWebAuthenticationSession?
    @Published private var access=""
    private let issuer="https://console.ictrek.com"
    private let client="com.vivibit.vivibot"
    @Published var rows=[String]()
    @Published var working=false
    @Published var notice=""
    var directoryAPI:AccountAPI {AccountAPI(access:access)}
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
                         "scope":"directory.read connections.read connections.write connections.use","nonce":UUID().uuidString,"code_challenge_method":"S256",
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
    @EnvironmentObject var account:ConsoleLogin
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

struct ServiceList:View {
    let config:Connection
    @Binding var selection:Connection
    var appsOnly=false
    var filter=""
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
            if !appsOnly {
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
            }
            NavigationLink(t("All connectors","全部连接器")){OrganizationDirectory(client:client,changed:{perform("list")})}
            Button(t("Refresh connectors","刷新连接器")){perform("list")}.onAppear{if appsOnly && apps.isEmpty{perform("list")}}
            ForEach(apps.indices,id:\.self){ i in
                let app=apps[i]
                let id=app["id"] as? String ?? ""
                if filter.isEmpty || (app["title"] as? String ?? id).localizedCaseInsensitiveContains(filter){
                HStack {
                    Text(app["title"] as? String ?? id)
                    Spacer()
                    if connected.contains(id){Label(t("Connected","已连接"),systemImage:"checkmark.circle").foregroundStyle(.green)}
                    else if app["sharedOnly"] as? Bool == true {Text(t("Organization only","仅组织管理"))}
                    else if pending==id {Button(t("Check authorization","检查授权")){perform("confirm",id:id)}}
                    else {Button(t("Connect","连接")){perform("connect",id:id)}}
                }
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

private enum WorkArea:String, CaseIterable {
    case apps, bots, approvals, artifacts
    var label:String {
        switch self {
        case .apps:return t("Apps","应用")
        case .bots:return t("Bots","机器人")
        case .approvals:return t("Needs you","待审批")
        case .artifacts:return t("Artifacts","成果")
        }
    }
    var path:String { self == .approvals ? "people/me/approvals" : rawValue }
}

struct OpenBotWorkspace:View {
    let config:Connection
    @State private var area=WorkArea.apps
    @State private var items=[Client.Object]()
    @State private var query=""
    @State private var notice=""
    @State private var loading=false
    @State private var action=""
    @State private var chosen=""
    @State private var confirm=false
    @State private var revision=UUID()
    @State private var preview=""
    @State private var showPreview=false
    private var client:Client {Client(engine:.openBot,config:config)}
    private var decisions:[String:String] {
        ["allow_conversation":t("Allow for this conversation","允许本次对话内的同类操作"),"allow_always":t("Always allow and save rule","始终允许并保存规则"),"allow_once":t("Allow once","仅允许这一次"),"deny":t("Deny","拒绝"),"handled":t("I handled this","我已自行处理")]
    }
    private func json(_ value:Any?) -> String {
        guard let value else{return ""}
        if let s=value as? String{return s}
        guard JSONSerialization.isValidJSONObject(value),
              let data=try? JSONSerialization.data(withJSONObject:value,options:[.prettyPrinted,.sortedKeys]) else{return String(describing:value)}
        return String(decoding:data,as:UTF8.self)
    }
    @MainActor private func load(_ command:String="",id:String="") async {
        let request=UUID(),current=area
        revision=request;loading=true;notice=""
        defer {if request==revision {loading=false}}
        do {
            if !command.isEmpty {
                guard Connection.valid(id) else{throw Failure.invalid}
                let data=try await client.workspaceAction(command,id:id)
                if command=="content",revision==request {
                    preview=json(data["markdown"] ?? data["source"] ?? data);showPreview=true
                    return
                }
            }
            guard current != .apps else{return}
            let result=try await client.openBotPages(current.path,key:current.rawValue)
            guard request==revision,!Task.isCancelled else{return}
            items=result.filter{Connection.valid($0["id"] as? String ?? "") && (current != .approvals || $0["status"] as? String=="pending")}
        } catch {
            if request==revision {items=[];notice=t("Could not verify the result. Refresh before retrying.","无法确认结果，请先刷新再重试。")}
        }
    }
    @ViewBuilder private func row(_ item:Client.Object) -> some View {
        let id=item["id"] as? String ?? ""
        let info=item["action"] as? Client.Object ?? [:]
        let title=(item["name"] ?? item["title"] ?? info["toolRef"]) as? String ?? id
        if query.isEmpty || title.localizedCaseInsensitiveContains(query){
            VStack(alignment:.leading,spacing:8){
                Text(title).font(.headline)
                if area == .bots {
                    Text(item["roleDescription"] as? String ?? "").foregroundStyle(.secondary)
                    let pinned=item["pinned"] as? Bool==true
                    Button(pinned ? t("Unpin","取消置顶"):t("Pin","置顶")){Task{await load(pinned ? "unpin":"pin",id:id)}}
                } else if area == .artifacts {
                    Text(item["kind"] as? String ?? "").foregroundStyle(.secondary)
                    Button(t("Preview","预览")){Task{await load("content",id:id)}}
                } else if area == .approvals {
                    ForEach(["botId","account","effect","scope","threadId","target","args"],id:\.self){key in
                        if let value=info[key]{Text(key+" · "+json(value)).font(.footnote).textSelection(.enabled)}
                    }
                    ForEach(item["allowedDecisions"] as? [String] ?? [],id:\.self){key in
                        if let label=decisions[key] {
                            Button(label){chosen=id;action=key;confirm=true}
                        }
                    }
                }
            }.buttonStyle(.borderless).disabled(loading)
        }
    }
    var body:some View {
        List {
            Picker("OpenBot",selection:$area){
                ForEach(WorkArea.allCases,id:\.self){key in Text(key.label).tag(key)}
            }.pickerStyle(.segmented).disabled(loading)
            if area == .apps {
                ServiceList(config:config,selection:.constant(config),appsOnly:true,filter:query)
            } else {
                if loading {ProgressView()}
                if !notice.isEmpty {Text(notice)}
                else if !loading && items.isEmpty {Text(t("Nothing here yet","暂无内容")).foregroundStyle(.secondary)}
                ForEach(items.indices,id:\.self){i in row(items[i])}
                Button(t("Refresh","刷新")){Task{await load()}}.disabled(loading)
            }
        }
        .navigationTitle("OpenBot").navigationBarTitleDisplayMode(.inline)
        .searchable(text:$query)
        .task(id:area){items=[];query="";await load()}
        .confirmationDialog(decisions[action] ?? "",isPresented:$confirm,titleVisibility:.visible){
            Button(decisions[action] ?? ""){let key=action,id=chosen;Task{await load(key,id:id)}}
        } message:{Text(chosen)}
        .sheet(isPresented:$showPreview){
            NavigationStack {ScrollView{Text(verbatim:preview).textSelection(.enabled).padding()}.toolbar{
                Button(t("Done","完成")){showPreview=false}
            }}
        }
    }
}

struct OrganizationDirectory:View {
    let client:Client
    let changed:()->Void
    @State private var query=""
    @State private var source="directory"
    @State private var entries=[Client.Object]()
    @State private var cursor=""
    @State private var total:Int?
    @State private var loading=false
    @State private var message=""
    @State private var addition:Client.Object?
    @State private var keyMode=false
    @State private var version=UUID()
    @Environment(\.dismiss) var dismiss
    func load(next:Bool=false){
        let current=UUID()
        version=current
        if !next{entries=[];cursor="";total=nil}
        loading=true;message=""
        var params=URLComponents()
        params.queryItems=[URLQueryItem(name:"source",value:source),URLQueryItem(name:"limit",value:"50"),URLQueryItem(name:"unavailable",value:"true")]
        if !query.isEmpty{params.queryItems?.append(URLQueryItem(name:"search",value:String(query.prefix(200))))}
        if !cursor.isEmpty{params.queryItems?.append(URLQueryItem(name:"cursor",value:cursor))}
        let path="/api/v2/organizations/"+client.config.org+"/app-directory?"+(params.percentEncodedQuery ?? "").replacingOccurrences(of:"+",with:"%2B")
        Task {
            defer{if current==version{loading=false}}
            do{
                let response=try await client.call(path)
                guard current==version,let page=response["entries"] as? [Client.Object] else{return}
                entries.append(contentsOf:page)
                cursor=response["nextCursor"] as? String ?? ""
                total=response["total"] as? Int
            }catch{if current==version{message=t("Directory unavailable. Try the built-in catalogue.","目录不可用，请尝试内置目录。")}}
        }
    }
    func install(_ entry:Client.Object){
        guard let id=entry["id"] as? String else{return}
        var body:Client.Object=["from":"directory","directoryEntryId":id]
        if keyMode{body["connectsWith"]="key"}
        loading=true
        Task{
            defer{loading=false}
            do{
                _=try await client.call("/api/v2/organizations/"+client.config.org+"/apps",body)
                changed();dismiss()
            }catch{message=t("Check organization permissions and app settings.","请检查组织权限及应用设置。")}
        }
    }
    @ViewBuilder func action(_ entry:Client.Object,_ key:Bool)->some View{
        let mode=key ? "API Key":entry["connectsWith"] as? String ?? ""
        let variant=key ? (entry["keyVersion"] as? Client.Object ?? [:]):entry
        let count=variant["actionCount"] as? Int
        let suffix=count.map{" · "+String($0)+t(" actions"," 个操作")} ?? ""
        if variant["appId"] is String {Text(t("Added","已添加")+" · "+mode+suffix).font(.footnote)}
        else{Button(t("Add","添加")+" · "+mode+suffix){keyMode=key;addition=entry}.buttonStyle(.borderless)}
    }
    var body:some View{
        List{
            Picker(t("Source","来源"),selection:$source){
                Text(t("All connectors","全部连接器")).tag("directory")
                Text(t("Catalogue","内置目录")).tag("catalogue")
            }.pickerStyle(.segmented).onChange(of:source){load()}
            if !message.isEmpty{Text(message)}
            if let total{Text(String(entries.count)+" / "+String(total)).font(.caption)}
            ForEach(entries.indices,id:\.self){i in
                let entry=entries[i]
                VStack(alignment:.leading,spacing:8){
                    Text(entry["title"] as? String ?? "").font(.headline)
                    Text(entry["summary"] as? String ?? "").font(.footnote).foregroundStyle(.secondary)
                    if let reason=entry["cannotConnect"] as? String{Text(reason)}
                    else{
                        action(entry,false)
                        if entry["keyVersion"] is Client.Object{action(entry,true)}
                    }
                }
            }
            if loading{ProgressView()}
            else if !cursor.isEmpty{Button(t("Load more","加载更多")){load(next:true)}}
        }.navigationTitle("OpenBot").searchable(text:$query)
        .onSubmit(of:.search){load()}.onAppear{load()}
        .onChange(of:query){version=UUID();entries=[];cursor="";loading=false;if query.isEmpty{load()}}
        .confirmationDialog(t("Add to organization?","添加到组织？"),isPresented:Binding(get:{addition != nil},set:{if !$0{addition=nil}}),presenting:addition){entry in
            Button(entry["title"] as? String ?? "OpenBot"){install(entry)}
        }
    }
}

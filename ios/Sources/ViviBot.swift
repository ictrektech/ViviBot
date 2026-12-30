import SwiftUI
import Security

@main struct ViviBotApp: App {
    @StateObject private var account=ConsoleLogin()
    var body: some Scene { WindowGroup { Chat().environmentObject(account) } }
}

private let navy = Color(red:0.20,green:0.33,blue:0.46)
func t(_ en:String,_ zh:String) -> String {
    Locale.preferredLanguages.first?.hasPrefix("zh")==true ? zh : en
}
struct Mascot: View {
    var body: some View {
        Image("Mascot").resizable().scaledToFit().frame(width:96,height:96)
            .clipShape(RoundedRectangle(cornerRadius:26,style:.continuous)).accessibilityHidden(true)
    }
}
@MainActor private final class Room: ObservableObject {
    @Published var lines:[Line]=[]
    @Published var partial=""
    @Published var draft=""
    @Published var notice=""
    @Published var job:Task<Void,Never>?
    var previous:String?
    @Published var unreachable=false
    func reset() { job?.cancel(); partial=""; unreachable=false;previous=nil; lines=[]; notice=""; draft="" }
    func send(_ engine:Endpoint,_ config:Connection) {
        let text=draft.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !text.isEmpty, text.utf16.count<=16000, job==nil else {return}
        lines.append(Line(mine:true,text:text))
        draft=""
        notice=""
        unreachable=false
        job=Task{
            defer { partial=""; job=nil }
            do {
                let (reply,id)=try await Client(engine:engine,config:config).send(text,lines:lines,previous:previous) { value in
                    if !Task.isCancelled { self.partial=value }
                }
                try Task.checkCancellation()
                previous=id
                lines.append(Line(mine:false,text:reply))
            } catch Failure.queueTimeout {
                if draft.isEmpty, lines.last?.mine==true, lines.last?.text==text {
                    lines.removeLast()
                    draft=text
                }
                notice=t("V-Scheduler timed out in the queue. Nothing ran. Send again when resources are available.","V-Scheduler 排队超时，任务尚未执行。请在资源可用后重新发送。")
            } catch Failure.http(let status) where status==429 {
                notice=t("Service busy or usage limit reached. No other model was used.","服务繁忙或已达到用量限制，没有切换到其他模型。")
            } catch Failure.http(let status) where [401,403].contains(status) {
                notice=t("Check the connection credentials.","请检查连接凭据和授权。")
            } catch Failure.unavailable {
                notice=t("This model is unavailable or no longer free.","该模型不可用或已不再免费。")
            } catch let e as URLError where [.cannotFindHost,.cannotConnectToHost,.notConnectedToInternet].contains(e.code) {
                unreachable = engine == .vos
                notice=t("Cannot reach the service.","无法连接服务。")
            } catch {
                if Task.isCancelled && lines.isEmpty {return}
                notice=t("No confirmed reply. Check the service before resending.","未确认回复，重发前请先检查服务端任务。")
            }
        }
    }
}
private struct Chat:View {

    @AppStorage("connection") private var connection:Endpoint = .vos
    private var useVOS:Bool {connection == .vos}
    @State private var rooms:[String:Room] = [:]
    @State private var fallback = false
    @State private var consent = false
    @State private var noServer = false
    private var endpoint:Endpoint { fallback ? .zen : connection }
    private var key:String { endpoint.rawValue }
    var body:some View {
        NavigationStack {
            VStack(spacing:0) {
                if fallback {
                    Button(t("Free chat only · Back to bot","仅免费问答 · 返回 Bot")){fallback=false}
                        .font(.footnote).padding(.vertical,6)
                } else {
                    Picker(t("Connection","连接位置"),selection:$connection) {
                        Text("VOS").tag(Endpoint.vos)
                        Text("OpenBot").tag(Endpoint.openBot)
                        Text("Token Mesh").tag(Endpoint.mesh)
                    }.pickerStyle(.segmented).padding(4).seaGlass(26).frame(maxWidth:420).padding(.horizontal).padding(.vertical,6)
                }
                if let room=rooms[key] {
                    Conversation(engine:endpoint,room:room,allowFallback:useVOS && !fallback && noServer,
                        requestFallback:{consent=true},changed:{
                            room.job?.cancel()
                            let draft = Connection.load(endpoint) != nil && room.lines.isEmpty ? room.draft : ""
                            room.reset()
                            room.draft = draft
                            checkServer()
                        }).id(key)
                }
            }
            .background(Ocean()).toolbarBackground(.hidden,for:.navigationBar)
            .onChange(of:key,initial:true){_,new in
                if rooms[new]==nil {rooms[new]=Room()}
                checkServer()
            }
            .toolbar {
                ToolbarItem(placement:.principal) {
                    Text("ViviBot").font(.headline)
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .confirmationDialog(t("Use an OpenCode free model for chat only? No existing messages will be shared.","仅使用 OpenCode 免费模型问答？不会发送已有 Bot 对话。"),isPresented:$consent,titleVisibility:.visible) {
                Button(t("Use free chat","使用免费问答")){fallback=true}
            }
        }
    }
    func checkServer(){
        noServer = Connection.load(.vos)==nil
    }
}
private struct Conversation:View {
    let engine:Endpoint

    @ObservedObject var room:Room
    let allowFallback:Bool
    let requestFallback:()->Void
    let changed:()->Void
    @State private var settings=false
    @State private var connected=false
    @State private var refreshID=UUID()
    @State private var loadingHistory=false
    @State private var computer=""
    @State private var historyError=""
    @MainActor private func reloadOpenBot() async {
        guard engine == .openBot, let config=Connection.load(engine), room.job == nil else {return}
        let id=refreshID
        loadingHistory=true
        historyError=""
        computer=""
        defer { if refreshID==id {loadingHistory=false} }
        let client=Client(engine:engine,config:config)
        async let status = try? client.computerState()
        do {
            let lines=try await client.recentMessages()
            guard !Task.isCancelled,refreshID==id,room.job==nil else {return}
            room.lines=lines
        } catch {
            guard !Task.isCancelled,refreshID==id else {return}
            historyError=t("Could not refresh this conversation.","未能刷新对话，请检查连接和读取权限。")
        }
        let state=await status
        guard !Task.isCancelled,refreshID==id,!config.botId.isEmpty else {return}
        switch state {
        case .ready: computer=t("Cloud computer online","云电脑在线")
        case .starting: computer=t("Cloud computer starting","云电脑启动中")
        case .absent: computer=t("Cloud computer starts on demand","云电脑按需启动")
        case .failed: computer=t("Cloud computer failed to start","云电脑启动失败")
        case .unreachable: computer=t("Cloud computer unreachable","云电脑无法连接")
        default: computer=t("Cloud computer status unavailable","无法获取云电脑状态")
        }
    }
    @Environment(\.colorScheme) var scheme
    var body:some View {
        VStack(spacing:8) {
            if connected,let c=Connection.load(engine) {
                Button {settings=true} label:{
                    Label(t("Model or conversation · ","模型或对话 · ")+c.target.replacingOccurrences(of:"scheduler/",with:"V-Scheduler · "),systemImage:"chevron.up.chevron.down")
                        .font(.subheadline).lineLimit(1).truncationMode(.middle)
                }.disabled(room.job != nil).padding(.horizontal)
            }
            if engine == .openBot && connected {
                Button { refreshID=UUID() } label:{
                    Label(computer.isEmpty ? t("Refresh conversation","刷新对话") : computer,systemImage:"arrow.clockwise")
                }.font(.footnote).disabled(loadingHistory || room.job != nil)
                if !historyError.isEmpty {Text(historyError).font(.footnote).foregroundStyle(.secondary)}
            }
            ScrollViewReader { proxy in
                GeometryReader { bounds in
                ScrollView {
                    LazyVStack(spacing:12) {
                        if loadingHistory && room.lines.isEmpty { ProgressView() } else if room.lines.isEmpty {
                            Welcome(height:bounds.size.height,engine:engine,connected:connected,setup:{settings=true}) { prompt in
                                room.draft=prompt
                            }
                        }
                        ForEach(room.lines) { line in
                            Text(line.text).textSelection(.enabled).padding(.vertical,10).padding(.horizontal,15)
                                .foregroundStyle(line.mine ? Color.white : Color.primary)
                                .background(line.mine ? navy : Color.secondary.opacity(0.11),in:RoundedRectangle(cornerRadius:20))
                                .padding(line.mine ? .leading:.trailing,40)
                                .frame(maxWidth:.infinity,alignment:line.mine ? .trailing:.leading)
                        }
                        if !room.partial.isEmpty {
                            Text(room.partial).textSelection(.enabled).frame(maxWidth:.infinity,alignment:.leading)
                        }
                        if room.job != nil { HStack { ProgressView();if room.partial.isEmpty { Text(t("Waiting for a reply","等待回复")) };Button(t("Stop waiting","停止等待")){room.job?.cancel()} }.font(.footnote) }
                        if !room.notice.isEmpty {Text(room.notice).font(.footnote).foregroundStyle(.secondary)}
                        Color.clear.frame(height:1).id("end")
                    }.frame(maxWidth:900).padding().frame(maxWidth:.infinity)
                }.scrollDismissesKeyboard(.interactively)
                 .onChange(of:room.lines.count,initial:true){_,_ in if !room.lines.isEmpty {proxy.scrollTo("end",anchor:.bottom)}}
                 .onChange(of:room.partial){_,value in if !value.isEmpty {proxy.scrollTo("end",anchor:.bottom)}}
                 .onChange(of:room.notice){_,_ in if !room.lines.isEmpty {proxy.scrollTo("end",anchor:.bottom)}}
            }
            }
            if allowFallback || (room.unreachable && engine == .vos) {
                Button(t("VOS unavailable · Free model for Q&A","VOS 未连接 · 使用免费模型问答"),action:requestFallback)
                    .font(.footnote)
            }
            HStack(alignment:.bottom) {
                TextField(t("Message","发送消息"),text:$room.draft,axis:.vertical).lineLimit(1...6).padding(.leading,10).padding(.vertical,7)
                Button {
                    if var config=Connection.load(engine){
                        if engine == .vos && config.target.isEmpty {config.target="OpenBot"}
                        room.send(engine,config)
                    }
                    else {settings=true}
                } label: {Image(systemName:"arrow.up.circle.fill").font(.system(size:36))}
                .accessibilityLabel(t("Send","发送")).disabled(loadingHistory || room.job != nil || room.draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || room.draft.utf16.count>16000)
            }.padding(9).seaGlass(30).frame(maxWidth:740)
             .padding(.horizontal).padding(.bottom,8)
        }.tint(scheme == .light ? navy : .cyan)

         .toolbar {
            ToolbarItem(placement:.topBarTrailing){NavigationLink {AppsView(draft:$room.draft)} label:{Image(systemName:"puzzlepiece.extension")}.accessibilityLabel(t("Apps","应用"))}
            if engine == .openBot, connected, let config=Connection.load(engine) {
                ToolbarItem(placement:.topBarTrailing){
                    NavigationLink {OpenBotWorkspace(config:config)} label:{Image(systemName:"square.grid.2x2")}
                    .accessibilityLabel(t("OpenBot workspace","OpenBot 工作区"))
                }
            }
            ToolbarItem(placement:.topBarTrailing){Button{settings=true}label:{Image(systemName:"slider.horizontal.3")}.accessibilityLabel(t("Settings","设置")).disabled(room.job != nil)}
         }
         .onAppear{connected=Connection.load(engine) != nil}
         .task(id:refreshID){await reloadOpenBot()}
         .sheet(isPresented:$settings){Setup(engine:engine){
             connected=Connection.load(engine) != nil
             changed()
             loadingHistory=false
             computer=""
             historyError=""
             refreshID=UUID()
         }}
    }
}
private struct Setup:View {
    let engine:Endpoint
    let changed:()->Void
    @Environment(\.dismiss) var dismiss
    @State var value=Connection(.vos)
    @State var error=""
    @State var confirm=false
    @State var verified=false
    @State var ids:[String]=[]
    @State var loading=false
    var direct:Bool {engine == .mesh || engine == .zen}
    var credentials:Connection {
        var copy=value
        if copy.token.isEmpty, let saved=Connection.load(engine),
           saved.origin == copy.origin, saved.org == copy.org {copy.token=saved.token}
        return copy
    }
    func refresh() {
        let client=Client(engine:engine,config:credentials)
        loading=true
        error=""
        Task {
            defer {loading=false}
            do {
                let list=try await client.availableModels()
                guard credentials.token == client.config.token else {return}
                ids=list
                if !ids.contains(value.target) {value.target=ids.first ?? ""}
                if ids.isEmpty {error=t("No chat models available","没有可用对话模型")}
            } catch {self.error=t("Check the API key and network.","请检查 API Key 和网络。")}
        }
    }
    var body:some View {
        NavigationStack {
            Form {
                Section {
                    Label(engine.instructions,systemImage:engine.symbol)
                        .font(.callout).padding(.vertical,6)
                }.listRowBackground(Color.clear)
                DirectorySection()
                Section {
                    if engine == .vos {
                        Link(destination: URL(string:"https://console.ictrek.com/console/devices/list")!) {
                            Label(t("View devices in Console","在 Console 查看已绑定设备"),systemImage:"desktopcomputer")
                        }
                    }
                    if engine == .mesh {
                        Link(t("Sign in with Console and create an API key","使用 Console 登录并创建 API Key"),destination:URL(string:"https://token.ictrek.com/#/console/keys")!)
                        Text(t("Import a key here or create one per device. Model usage may incur charges.","可在多台设备导入同一把密钥，也可每台设备单独创建。模型调用可能产生费用。")).font(.footnote)
                    }
                    if !direct {TextField("https://",text:$value.origin).keyboardType(.URL).onChange(of:value.origin){_,_ in value.token="";verified=false}}
                    if engine == .openBot { TextField(t("Organization ID","组织 ID"),text:$value.org).onChange(of:value.org){_,_ in value.target="";value.botId=""}; TextField(t("Bot ID (optional for groups)","Bot ID（群组可留空）"),text:$value.botId) }
                    if engine == .openBot {TextField(engine.targetLabel,text:$value.target)}
                    if engine == .vos {
                        VOSLogin(value:$value,ready:$verified)
                    } else {
                        SecureField("API Key",text:$value.token)
                            .onChange(of:value.token){_,_ in ids=[];error=""}
                    }
                    if engine == .openBot {
                        ServiceList(config:credentials,selection:$value).id([value.origin,value.org,value.token])
                    }
                    if direct {
                        Button(t("Load chat models","加载对话模型")){refresh()}.disabled(loading)
                        if !ids.isEmpty {
                            Picker(t("Model","模型"),selection:$value.target){
                                ForEach(ids,id: \.self){id in Text(id).tag(id)}
                            }
                        } else if !value.target.isEmpty {Text(value.target).font(.caption)}
                    }
                } footer:{
                    Text(engine == .zen ? t("Only free chat models are allowed. Your messages go to OpenCode. Requires your own API key.","仅允许免费对话模型。消息将发送给 OpenCode，请使用个人 API 密钥。") : t("Messages go to the selected service. Changing the connection clears the local chat.","消息会发送到所选服务。更换连接会清空本地对话。"))
                }
                if !error.isEmpty {Text(error).foregroundStyle(.red)}
                if Connection.load(engine) != nil {
                    Button(t("Disconnect","断开连接"),role:.destructive){confirm=true}
                }
                Link(t("Privacy policy","隐私政策"),destination:URL(string:"https://vai.vivibit.com/vivibot/privacy/")!)
            }.scrollContentBackground(.hidden).background(Ocean()).autocorrectionDisabled().textInputAutocapitalization(.never)
             .navigationTitle(engine.rawValue).navigationBarTitleDisplayMode(.inline)
             .toolbar {
                ToolbarItem(placement:.cancellationAction){Button(t("Cancel","取消")){dismiss()}}
                ToolbarItem(placement:.confirmationAction){Button(t("Save","保存")){
                    while value.origin.hasSuffix("/"){value.origin.removeLast()}
                    do { try credentials.store(engine);changed();dismiss() }
                    catch {self.error=t("Check the HTTPS URL, ID and credentials.","请检查 HTTPS 地址、ID 和凭据。")}
                }.disabled(engine == .vos ? !verified : direct && (loading || !ids.contains(value.target)))}
             }.onAppear{
                value=Connection.load(engine) ?? Connection(engine)
                value.token=""

             }
             .confirmationDialog(t("Remove saved credentials?","移除已保存的凭据？"),isPresented:$confirm){
                Button(t("Disconnect","断开连接"),role:.destructive){
                    if SecItemDelete(Connection.key(engine) as CFDictionary)==errSecSuccess {changed();dismiss()}
                    else {error=t("Could not delete credentials.","无法移除凭据。")}
                }
             }
        }
    }
}

private struct VOSLogin:View {
    @Binding var value:Connection
    @Binding var ready:Bool
    @State private var username=""
    @State private var password=""
    @State private var options=[String:String]()
    @State private var busy=false
    @State private var notice=""
    @State private var pairing=false
    @State private var saved=Connection.load(.vos)
    func connect(reuse:Bool=false) {
        let origin=value.origin
        let name=username, secret=password, token=value.token
        busy=true;ready=false;notice="";options=[:]
        Task {
            defer {busy=false;password=""}
            do {
                var c=value
                if reuse {
                    guard let saved, saved.origin==origin else {throw Failure.invalid}
                    c=saved
                } else if !pairing {c=try await Client.login(origin:origin,username:name,password:secret)}
                else if !token.hasPrefix("vb_") {throw Failure.invalid}
                let rows=try await Client(engine:.vos,config:c).vosOptions()
                guard origin==value.origin else {return}
                value.token=c.token
                options=rows
                if rows[value.target]==nil {value.target=rows.keys.sorted().first ?? ""}
                ready=true
            } catch Failure.unavailable {notice=t("No accessible services. Check ViviBot links and V-Scheduler on your NAS.","没有可用服务，请检查 NAS 上的 ViviBot 连接和 V-Scheduler 权限。")}
            catch let error as URLError where [.serverCertificateUntrusted,.serverCertificateHasUnknownRoot,.serverCertificateHasBadDate,.serverCertificateNotYetValid].contains(error.code) {
                notice=t("The NAS certificate could not be verified. Use a matching HTTPS address and ask your administrator to verify the certificate on this device.","无法验证 NAS 证书。请使用与证书匹配的 HTTPS 地址，并联系管理员核实此设备上的证书信任。")
            }
            catch Failure.http(let status) where [401,403].contains(status) {
                notice=t("Sign in again and check VOS app permissions.","请重新登录并检查 VOS 应用权限。")
            }
            catch {notice=t("Check your HTTPS address, trusted certificate and sign-in details.","请检查 HTTPS 地址、证书信任和登录信息。")}
        }
    }
    var body:some View {
        Group {
            if !pairing, let saved, saved.origin==value.origin, username.isEmpty, password.isEmpty {
                Button {connect(reuse:true)} label:{
                    Label(t("Load models with saved session","使用已保存的登录加载模型"),systemImage:"arrow.clockwise")
                }
            }
            if pairing {SecureField(t("Device token","设备令牌"),text:$value.token)}
            else {
                TextField(t("VOS username","VOS 用户名"),text:$username).textContentType(.username)
                SecureField(t("VOS password","VOS 密码"),text:$password).textContentType(.password)
            }
            Button(pairing ? t("Load services","加载服务"):t("Sign in and load models","登录并加载模型")){connect()}
            if busy {ProgressView()}
            if ready {
                Picker(t("Model or service","模型或服务"),selection:$value.target){
                    ForEach(options.keys.sorted(),id:\.self){id in Text(options[id] ?? id).tag(id)}
                }.pickerStyle(.inline)
            }
            if !notice.isEmpty {Text(notice).font(.footnote)}
            Button(pairing ? t("Use VOS account","使用 VOS 账号"):t("Advanced · Pair with device token","高级 · 使用设备令牌配对")){
                pairing.toggle();value.token="";password="";ready=false;notice=""
            }
        }.disabled(busy)
        .onChange(of:value.origin){_,_ in
            password="";options=[:];ready=false;notice=""
        }
        .onChange(of:username){_,_ in ready=false}
        .onChange(of:password){_,p in if !p.isEmpty {ready=false}}
        .onChange(of:value.token){_,token in if pairing {ready=false}}
    }
}

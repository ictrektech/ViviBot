import SwiftUI
import Security

@main struct ViviBotApp: App {
    var body: some Scene { WindowGroup { Chat() } }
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
    @Published var draft=""
    @Published var notice=""
    @Published var job:Task<Void,Never>?
    var previous:String?
    @Published var unreachable=false
    func reset() { unreachable=false;previous=nil; lines=[]; notice=""; draft="" }
    func send(_ engine:Endpoint,_ config:Connection) {
        let text=draft.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !text.isEmpty, text.utf16.count<=16000, job==nil else {return}
        lines.append(Line(mine:true,text:text))
        draft=""
        notice=""
        unreachable=false
        job=Task{
            defer { job=nil }
            do {
                let (reply,id)=try await Client(engine:engine,config:config).send(text,lines:lines,previous:previous)
                try Task.checkCancellation()
                previous=id
                lines.append(Line(mine:false,text:reply))
            } catch Failure.http(let status) where status==429 {
                notice=t("Usage limit reached. No other model was used.","已达到用量限制，没有切换到其他模型。")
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
    @Environment(\.colorScheme) var scheme
    var body:some View {
        VStack(spacing:8) {
            ScrollViewReader { proxy in
                GeometryReader { bounds in
                ScrollView {
                    LazyVStack(spacing:12) {
                        if room.lines.isEmpty {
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
                        if room.job != nil { HStack { ProgressView();Text(t("Waiting for a reply","等待回复"));Button(t("Stop waiting","停止等待")){room.job?.cancel()} }.font(.footnote) }
                        if !room.notice.isEmpty {Text(room.notice).font(.footnote).foregroundStyle(.secondary)}
                        Color.clear.frame(height:1).id("end")
                    }.frame(maxWidth:900).padding().frame(maxWidth:.infinity)
                }.scrollDismissesKeyboard(.interactively)
                 .onChange(of:room.lines.count,initial:true){_,_ in if !room.lines.isEmpty {proxy.scrollTo("end",anchor:.bottom)}}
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
                .accessibilityLabel(t("Send","发送")).disabled(room.job != nil || room.draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || room.draft.utf16.count>16000)
            }.padding(9).seaGlass(30).frame(maxWidth:740)
             .padding(.horizontal).padding(.bottom,8)
        }.tint(scheme == .light ? navy : .cyan)

         .toolbar {
            ToolbarItem(placement:.topBarTrailing){Button{settings=true}label:{Image(systemName:"slider.horizontal.3")}.accessibilityLabel(t("Settings","设置")).disabled(room.job != nil)}
         }
         .onAppear{connected=Connection.load(engine) != nil}
         .sheet(isPresented:$settings){Setup(engine:engine){connected=Connection.load(engine) != nil;changed()}}
    }
}
private struct Setup:View {
    let engine:Endpoint
    let changed:()->Void
    @Environment(\.dismiss) var dismiss
    @State var value=Connection(.vos)
    @State var error=""
    @State var confirm=false
    @State var ids:[String]=[]
    @State var loading=false
    var direct:Bool {engine == .mesh || engine == .zen}
    var credentials:Connection {
        var copy=value
        if direct && copy.token.isEmpty {copy.token=Connection.load(engine)?.token ?? ""}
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
                    if !direct {TextField("https://",text:$value.origin).keyboardType(.URL)}
                    if engine == .openBot { TextField("Organization ID",text:$value.org); TextField(t("Bot ID (optional for groups)","Bot ID（群组可留空）"),text:$value.botId) }
                    if engine == .openBot {TextField(engine.targetLabel,text:$value.target)}
                    if engine == .vos {
                        Picker(t("Run on VOS","在 VOS 上运行"),selection:$value.target){
                            Text("OpenBot").tag("OpenBot")
                            Text("Token Mesh").tag("Mesh")
                            Text("OpenCode").tag("Zen")
                        }
                    }
                    if engine == .openBot { ServiceList(config:value).id([value.origin,value.org,value.token]) }
                    SecureField(engine == .vos ? t("Device token","设备令牌") : "API Key",text:$value.token)
                        .onChange(of:value.token){_,_ in ids=[];error=""}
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
                }.disabled(direct && (loading || !ids.contains(value.target)))}
             }.onAppear{
                value=Connection.load(engine) ?? Connection(engine)
                value.token=""
                if engine == .vos && value.target.isEmpty {value.target="OpenBot"}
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

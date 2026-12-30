import SwiftUI

struct AppsView:View {
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var phase
    @EnvironmentObject var console:ConsoleLogin
    @Environment(\.dismiss) var dismiss
    @Binding var draft:String
    @State private var local=[AppAccount]()
    @State private var remote=[AppAccount]()
    @State private var provider="github"
    @State private var label=""
    @State private var secret=""
    @State private var preview=""
    @State private var notice=""
    @State private var busy=false
    @State private var pending:AppAccount?
    @State private var isCloud=false
    @State private var syncAfter=false
    @State private var address=""
    @State private var term=""
    @State private var cursor=""
    @State private var entries=[MCP.Entry]()
    @State private var tools=[MCP.Tool]()
    @State private var target:AppAccount?
    @State private var cloudTool=false
    @State private var selection=""
    @State private var arguments="{}"
    @State private var confirming=false
    @State private var argumentError=false
    func searchRegistry(_ next:String){
        perform{(entries,cursor)=try await MCP.find(term,next)}
    }
    @ViewBuilder var registry:some View {
        TextField(t("Search the public MCP registry","搜索公共 MCP 目录"),text:$term)
            .onChange(of:term){entries=[];cursor=""}
        Button(t("Search","搜索")){searchRegistry("")}
        ForEach(entries){entry in
            Button{secret="";address=entry.id;label=entry.title;entries=[];cursor=""} label:{
                VStack(alignment:.leading){Text(entry.title);Text(entry.id).font(.caption)}
            }
        }
        if !cursor.isEmpty{Button(t("Next page","下一页")){searchRegistry(cursor)}}
        TextField("https://…/mcp",text:$address).textInputAutocapitalization(.never).autocorrectionDisabled().onChange(of:address){secret=""}
        Text(t("Verify the server before sharing a token. Synced addresses must contain no secrets.","提供令牌前请核对服务器。同步的地址中不能含密钥。")).font(.caption)
    }
    @ViewBuilder var toolPanel:some View {
        if let app=target,let selected=tools.first(where:{$0.id==selection}){
            Section(app.label){
                Text(app.endpointAddress).font(.caption)
                Picker(t("Tool","工具"),selection:$selection){
                    ForEach(tools){tool in Text(tool.id).tag(tool.id)}
                }.onChange(of:selection){arguments="{}"}
                DisclosureGroup(t("Description and input schema","说明和输入格式")){
                    Text(selected.detail).font(.caption.monospaced()).textSelection(.enabled)
                }
                Text(t("Arguments · JSON","参数 · JSON")).font(.caption)
                TextEditor(text:$arguments).font(.body.monospaced()).frame(minHeight:80).textInputAutocapitalization(.never).autocorrectionDisabled()
                if argumentError{Text(t("Enter a valid JSON object, up to 16 KB.","请输入有效的 JSON 对象，最多 16 KB。")).foregroundStyle(.red)}
                Button(t("Run tool","运行工具")){
                    guard let checked=try? MCP.checkedArguments(arguments) else{argumentError=true;return}
                    arguments=checked;argumentError=false;confirming=true
                }
                    .sheet(isPresented:$confirming){
                      NavigationStack {
                        Form{
                          Text(app.endpointAddress);Text(selected.id);Text(arguments).font(.body.monospaced()).textSelection(.enabled)
                        Button(t("Run tool","运行工具")){
                            confirming=false
                            let api=console.directoryAPI,cloud=cloudTool,args=arguments
                            perform{
                                let key=cloud ? try await api.grant(app,tool:selected.id):app.token
                                guard !cloud || console.directoryAPI.access==api.access else{return}
                                let result=try await MCP(app.endpointAddress,key).run(tool:selected.id,arguments:args)
                                guard !cloud || console.directoryAPI.access==api.access else{return}
                                preview=result.1
                                if preview.isEmpty{notice=t("No text returned","没有返回文本")}
                            }
                        }
                                            }.navigationTitle(t("Confirm request","确认请求")).toolbar{
                            ToolbarItem(placement:.cancellationAction){Button(t("Cancel","取消")){confirming=false}}
                        }
                      }
                    }
            }
        }
    }
    @MainActor func perform(_ work:@escaping () async throws -> Void){
        guard !busy else{return}
        busy=true;notice="";preview=""
        Task { @MainActor in
            defer{busy=false}
            do{try await work()}
            catch Failure.expired {console.clear();remote=[];notice=t("Sign in again","请重新登录")}
            catch let consent as AppConsent {
                openURL(consent.url)
                notice=t("Finish authorization, then refresh.","请在浏览器完成授权后刷新。")
            }catch{notice=t("Check sign-in and read access, then retry.","请检查登录状态和读取权限后重试。")}
        }
    }
    func refresh() async throws {
        remote=[]
        if console.connected{
            let api=console.directoryAPI
            let rows=try await api.connections()
            guard console.directoryAPI.access==api.access else{return}
            if cloudTool,let app=target,!rows.contains(where:{$0.id==app.id && $0.endpoint==app.endpoint && $0.state=="ready"}){target=nil;preview=""}
            remote=rows
        }
    }
    func row(_ app:AppAccount,cloud:Bool)->some View {
        VStack(alignment:.leading,spacing:6){
            Text(app.name+" · "+app.label).font(.headline)
            if app.provider=="mcp"{Text(app.endpointAddress).font(.caption)}
            if cloud {Text(app.source+" · "+app.state).font(.caption)}
            HStack{
                Button(app.state=="reauthorize" ? t("Authorize","授权"):t("Preview","预览")){
                    perform{
                        target=nil
                        let api=console.directoryAPI
                        let key=cloud ? try await api.grant(app) : app.token
                        guard !cloud || console.directoryAPI.access==api.access else{return}
                        if app.provider=="mcp"{
                            let rows=try await MCP(app.endpointAddress,key).run().0
                            guard !cloud || console.directoryAPI.access==api.access else{return}
                            tools=rows;target=app;cloudTool=cloud;selection=rows.first?.id ?? "";arguments="{}"
                            if rows.isEmpty{notice=t("No tools","没有可用工具")}
                            return
                        }
                        let values=try await app.preview(using:key)
                        guard !cloud || console.directoryAPI.access==api.access else{return}
                        preview=values.joined(separator:"\n")
                        if preview.isEmpty{notice=t("No items","暂无内容")}
                    }
                }.disabled(app.state=="offline")
                if !cloud && console.connected {
                    Button(t("Sync connection","同步连接")){perform{try await console.directoryAPI.share(app);try await refresh()}}
                }
                Spacer()
                Button(role:.destructive){isCloud=cloud;pending=app}label:{Image(systemName:"trash")}
                    .accessibilityLabel(t("Disconnect","断开连接"))
            }.buttonStyle(.borderless)
        }
    }
    var body:some View {
        Form {
            if busy{ProgressView()}
            if !notice.isEmpty{Text(notice)}
            if !preview.isEmpty{
                Section(t("Preview","预览")){
                    Text(preview).textSelection(.enabled)
                    Button(t("Insert into draft","插入草稿")){draft+=(draft.isEmpty ? "":"\n")+preview;dismiss()}
                }
            }
            toolPanel
            Section(t("Direct connection","本机直连")){
                Picker(t("Service","服务"),selection:$provider){
                    ForEach(AppAccount.names.keys.sorted(),id:\.self){key in Text(AppAccount.names[key]!).tag(key)}
                }.onChange(of:provider){secret=""}
                if provider=="mcp"{registry}
                TextField(t("Account label","账号备注"),text:$label)
                SecureField(provider=="mcp" ? t("Bearer token (optional)","Bearer 令牌（可选）"):t("Service access token","服务访问令牌"),text:$secret).textInputAutocapitalization(.never).autocorrectionDisabled()
                if console.connected{Toggle(t("Sync connection to Console","同步连接到 Console"),isOn:$syncAfter)}
                Button(t("Verify and add","验证并添加")){
                    let item=AppAccount(provider:provider,label:label.trimmingCharacters(in:.whitespacesAndNewlines),token:secret,endpoint:provider=="mcp" ? address:nil)
                    secret=""
                    perform{
                        var rows=try AppAccount.load()
                        guard !item.label.isEmpty,item.label.count<=80,!rows.contains(where:{$0.provider==item.provider && $0.label==item.label}) else{throw Failure.invalid}
                        _=try await item.preview(using:item.token)
                        rows=try AppAccount.load()
                        rows.append(item);try AppAccount.save(rows);local=rows;label=""
                        if syncAfter && console.connected{
                            syncAfter=false
                            do{try await console.directoryAPI.share(item);try await refresh()}
                            catch{notice=t("Saved on this device. Retry Console sync.","已保存在本机，请重试 Console 同步。")}
                        }
                    }
                }.disabled((provider=="mcp" ? address.isEmpty:secret.isEmpty) || label.isEmpty)
                ForEach(local){app in row(app,cloud:false)}
            }
            DirectorySection()
            if console.connected{
                Section("Console"){
                    Button(t("Refresh connections","刷新连接")){perform{try await refresh()}}
                    ForEach(remote){app in row(app,cloud:true)}
                }
            }
            Section("OpenBot"){
                if let config=Connection.load(.openBot){
                    NavigationLink(t("Organization apps","组织应用")){OpenBotWorkspace(config:config)}
                }else{Text(t("Connect OpenBot in Settings to sync organization apps.","在设置中连接 OpenBot 即可同步组织应用。"))}
            }
        }.disabled(busy).navigationTitle(t("Apps","应用"))
        .onAppear{perform{local=try AppAccount.load();try await refresh()}}
        .onChange(of:phase){if phase == .active && console.connected{perform{try await refresh()}}}
        .task(id:console.connected){
            while console.connected && !Task.isCancelled {
                do{try await Task.sleep(for:.seconds(60))}catch{return}
                if !busy && phase == .active && !confirming && pending==nil {
                    do{try await refresh()}catch{remote=[];if cloudTool{target=nil;preview=""}}
                }
            }
        }
        .onChange(of:console.connected){remote=[];target=nil;pending=nil;preview="";syncAfter=false;if console.connected{perform{try await refresh()}}}
        .confirmationDialog(t("Disconnect","断开连接")+" · "+(isCloud ? "Console":"iOS"),isPresented:Binding(get:{pending != nil},set:{if !$0{pending=nil}}),presenting:pending){app in
            Button(t("Disconnect","断开连接"),role:.destructive){
                perform{
                    target=nil
                    if isCloud{try await console.directoryAPI.remove(app);try await refresh()}
                    else{let rows=try AppAccount.load().filter{$0.id != app.id};try AppAccount.save(rows);local=rows}
                }
            }
        }
    }
}

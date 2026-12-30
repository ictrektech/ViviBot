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

struct ServiceList:View {
    let config:Connection
    @State private var rows=[String]()
    @State private var busy=false
    var body:some View {
        Button(t("Refresh my OpenBot services","刷新我的 OpenBot 服务")){
            busy=true
            Task {
                defer{busy=false}
                var c=config
                c.target="list"
                do {
                    rows=try await Client(engine:.openBot,config:c).directoryRows(console:false)
                    if rows.isEmpty {rows=[t("No personal connections","没有个人连接")]}
                }catch{rows=[t("Check organization and key","请检查组织和密钥")]}
            }
        }.disabled(busy)
        ForEach(rows.indices,id:\.self){i in Text(rows[i]).font(.footnote)}
    }
}

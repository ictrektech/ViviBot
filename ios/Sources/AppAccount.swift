import Foundation
import Security

struct AppAccount:Identifiable,Codable {
    var id=UUID().uuidString
    let provider:String
    let label:String
    var token=""
    var state=""
    var source="direct"
    var revision:String?
    var endpoint:String?
    static let names=["mcp":"MCP","gmail":"Gmail","outlook":"Outlook","calendar":"Google Calendar","drive":"Google Drive","github":"GitHub","slack":"Slack","teams":"Microsoft Teams","linear":"Linear","notion":"Notion","hubspot":"HubSpot"]
    var endpointAddress:String {endpoint ?? ""}
    var name:String {Self.names[provider] ?? provider}
    static var query:[String:Any] {
        [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"com.vivibit.vivibot.apps",kSecAttrAccount as String:"local"]
    }
    static func load() throws -> [AppAccount] {
        var q=query,result:CFTypeRef?
        q[kSecReturnData as String]=true
        let status=SecItemCopyMatching(q as CFDictionary,&result)
        if status==errSecItemNotFound{return []}
        guard status==errSecSuccess,let bytes=result as? Data else{throw Failure.storage}
        return try JSONDecoder().decode([AppAccount].self,from:bytes)
    }
    static func save(_ accounts:[AppAccount]) throws {
        let changes=[kSecValueData as String:try JSONEncoder().encode(accounts)]
        let status=SecItemUpdate(query as CFDictionary,changes as CFDictionary)
        if status==errSecItemNotFound {
            var q=query
            q[kSecValueData as String]=changes[kSecValueData as String]
            q[kSecAttrAccessible as String]=kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            guard SecItemAdd(q as CFDictionary,nil)==errSecSuccess else{throw Failure.storage}
        } else if status != errSecSuccess {throw Failure.storage}
    }
    func preview(using secret:String,transport:URLSession=Client.session) async throws -> [String] {
        typealias Obj=[String:Any]
        let url:String,path:[String],field:String
        var body:Obj?
        switch provider {
        case "mcp":return try await MCP(endpointAddress,secret).run().0.map{$0.id}
        case "github":url="https://api.github.com/user/repos?sort=updated&per_page=10";path=[];field="full_name"
        case "drive":url="https://www.googleapis.com/drive/v3/files?pageSize=10&fields=files(name)";path=["files"];field="name"
        case "calendar":url="https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=10";path=["items"];field="summary"
        case "gmail":url="https://gmail.googleapis.com/gmail/v1/users/me/labels";path=["labels"];field="name"
        case "outlook":url="https://graph.microsoft.com/v1.0/me/mailFolders?$select=displayName";path=["value"];field="displayName"
        case "teams":url="https://graph.microsoft.com/v1.0/me/joinedTeams";path=["value"];field="displayName"
        case "slack":url="https://slack.com/api/conversations.list?limit=10";path=["channels"];field="name"
        case "notion":url="https://api.notion.com/v1/search";path=["results"];field="url";body=["page_size":10]
        case "linear":url="https://api.linear.app/graphql";path=["data","viewer","assignedIssues","nodes"];field="title";body=["query":"{ viewer { assignedIssues(first: 10) { nodes { title } } } }"]
        case "hubspot":url="https://api.hubapi.com/crm/v3/objects/companies?limit=10&properties=name";path=["results"];field="properties.name"
        default:throw Failure.invalid
        }
        guard !secret.isEmpty,secret.count<=8192,!secret.contains(where:{$0.isWhitespace}),let endpoint=URL(string:url) else{throw Failure.invalid}
        var request=URLRequest(url:endpoint,timeoutInterval:15)
        request.setValue(provider=="linear" && secret.hasPrefix("lin_api_") ? secret:"Bearer "+secret,forHTTPHeaderField:"Authorization")
        if provider=="notion"{request.setValue("2022-06-28",forHTTPHeaderField:"Notion-Version")}
        if let body {
            request.httpMethod="POST"
            request.setValue("application/json",forHTTPHeaderField:"Content-Type")
            request.httpBody=try JSONSerialization.data(withJSONObject:body)
        }
        let (data,res)=try await transport.data(for:request)
        guard (res as? HTTPURLResponse)?.statusCode==200 else{throw Failure.invalid}
        var value=try JSONSerialization.jsonObject(with:data)
        for part in path {
            guard let child=(value as? Obj)?[part] else{throw Failure.invalid}
            value=child
        }
        guard let rows=value as? [Obj] else{throw Failure.invalid}
        return rows.prefix(10).compactMap { row in
            let label=field=="properties.name" ? (row["properties"] as? Obj)?["name"] : row[field]
            return (label as? String).map{String($0.prefix(300))}
        }
    }
}

struct AppConsent:Error {let url:URL}

struct AccountAPI {
    let access:String
    var transport:URLSession=Client.session
    private let issuer="https://console.ictrek.com"

    private func appsAPI(_ method:String,_ item:AppAccount?=nil,body:Client.Object?=nil,cursor:String?=nil) async throws -> Client.Object {
        guard !access.isEmpty else{throw Failure.expired}
        var path=issuer+"/api/v1/vivi/connections"
        if let item {
            guard item.id.range(of:"^[A-Za-z0-9_-]{1,128}$",options:.regularExpression) != nil else{throw Failure.invalid}
            path+="/"+item.id+(method=="POST" ? "/grants":"")
        }
        var components=URLComponents(string:path)!
        if method=="GET"{
            components.queryItems=[URLQueryItem(name:"limit",value:"50")]
            if let cursor{components.queryItems?.append(URLQueryItem(name:"cursor",value:cursor))}
        }
        guard let url=components.url else{throw Failure.invalid}
        var request=URLRequest(url:url,timeoutInterval:15)
        request.httpMethod=method
        request.setValue("Bearer "+access,forHTTPHeaderField:"Authorization")
        if method != "GET"{request.setValue(UUID().uuidString,forHTTPHeaderField:"Idempotency-Key")}
        if let revision=item?.revision,method=="DELETE"{request.setValue(revision,forHTTPHeaderField:"If-Match")}
        if let body{
            request.setValue("application/json",forHTTPHeaderField:"Content-Type")
            request.httpBody=try JSONSerialization.data(withJSONObject:body)
        }
        let (data,response)=try await transport.data(for:request)
        guard let http=response as? HTTPURLResponse else{throw Failure.invalid}
        if http.statusCode==401{throw Failure.expired}
        guard (200..<300).contains(http.statusCode) else{throw Failure.invalid}
        if data.isEmpty{return [:]}
        guard let result=try JSONSerialization.jsonObject(with:data) as? Client.Object else{throw Failure.invalid}
        return result
    }
    func connections() async throws -> [AppAccount] {
        var rows=[String:AppAccount](),seen=Set<String>(),cursor:String?
        repeat {
            guard seen.count<100,seen.insert(cursor ?? "").inserted else{throw Failure.invalid}
            let page=try await appsAPI("GET",cursor:cursor)
            guard let accounts=page["connections"] as? [Client.Object] else{throw Failure.invalid}
            for row in accounts {
                guard let id=row["id"] as? String else{throw Failure.invalid}
                if row["deletedAt"] is String || row["state"] as? String=="revoked"{rows[id]=nil;continue}
                guard let provider=row["provider"] as? String,let label=row["displayName"] as? String,let source=row["source"] as? String,let state=row["state"] as? String else{continue}
                let address=row["endpoint"] as? String
                if provider=="mcp",(try? MCP(address ?? "",""))==nil{continue}
                rows[id]=AppAccount(id:id,provider:provider,label:label,state:state,source:source,revision:row["revision"].map{String(describing:$0)},endpoint:address)
            }
            cursor=page["nextCursor"] as? String
        }while cursor?.isEmpty==false
        return rows.values.sorted{$0.label<$1.label}
    }
    func share(_ item:AppAccount) async throws {
        var data:Client.Object=["provider":item.provider,"displayName":item.label,"source":"direct","capabilities":item.provider=="mcp" ? ["read","invoke"]:["read"]]
        if item.provider=="mcp"{data["endpoint"]=item.endpointAddress}
        _=try await appsAPI("PUT",item,body:data)
    }
    func remove(_ item:AppAccount) async throws {_=try await appsAPI("DELETE",item)}
    func grant(_ item:AppAccount,tool:String?=nil) async throws -> String {
        var body:Client.Object=["provider":item.provider,"scope":tool==nil ? "read":"invoke"]
        if let tool{body["tool"]=tool}
        let data=try await appsAPI("POST",item,body:body)
        guard data["connectionId"] as? String==item.id,data["provider"] as? String==item.provider else{throw Failure.invalid}
        if data["state"] as? String=="reauthorize",let raw=data["authorizationUrl"] as? String,
           let url=URL(string:raw),url.scheme=="https",url.host=="console.ictrek.com",url.port==nil,
           url.user==nil,url.password==nil,url.path.hasPrefix("/oauth/"){
            throw AppConsent(url:url)
        }
        if item.provider=="mcp"{guard data["endpoint"] as? String==item.endpoint else{throw Failure.invalid}}
        guard let seconds=data["expiresIn"] as? Int,(1...3600).contains(seconds),let token=data["accessToken"] as? String else{throw Failure.invalid}
        return token
    }
}

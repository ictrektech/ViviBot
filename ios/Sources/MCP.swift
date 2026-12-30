import Foundation

struct MCP {
    typealias Object=[String:Any]
    struct Tool:Identifiable {
        let id:String
        let detail:String
    }
    struct Entry:Identifiable {
        let id:String
        let title:String
    }
    let url:URL
    let token:String
    var transport:URLSession=Client.session
    init(_ address:String,_ token:String) throws {
        guard let value=URL(string:address),value.scheme=="https",let host=value.host,
              host.range(of:"^[a-z0-9.-]+[.][a-z]{2,}$",options:.regularExpression) != nil,
              !host.hasSuffix(".local"),value.user==nil,value.password==nil,value.port==nil,
              value.query==nil,value.fragment==nil,address.count<=1024,token.count<=8192,
              !token.contains(where:{$0.isWhitespace}) else{throw Failure.invalid}
        self.url=value;self.token=token
    }
    static func find(_ term:String,_ cursor:String) async throws -> ([Entry],String) {
        var parts=URLComponents(string:"https://registry.modelcontextprotocol.io/v0.1/servers")!
        parts.queryItems=[URLQueryItem(name:"version",value:"latest"),URLQueryItem(name:"limit",value:"50")]
        if !term.isEmpty{parts.queryItems?.append(URLQueryItem(name:"search",value:String(term.prefix(200))))}
        if !cursor.isEmpty{parts.queryItems?.append(URLQueryItem(name:"cursor",value:cursor))}
        guard let url=parts.url else{throw Failure.invalid}
        let (bytes,response)=try await Client.session.data(for:URLRequest(url:url,timeoutInterval:15))
        guard (response as? HTTPURLResponse)?.statusCode==200,let data=try JSONSerialization.jsonObject(with:bytes) as? Object,
              let rows=data["servers"] as? [Object] else{throw Failure.invalid}
        var entries=[Entry]()
        for row in rows {
            guard let server=row["server"] as? Object,let name=server["name"] as? String,let remotes=server["remotes"] as? [Object] else{continue}
            for remote in remotes where remote["type"] as? String=="streamable-http" {
                guard let raw=remote["url"] as? String,!raw.contains("{"),(try? MCP(raw,"")) != nil,
                      !entries.contains(where:{$0.id==raw}) else{continue}
                entries.append(Entry(id:raw,title:(server["title"] as? String) ?? name))
            }
        }
        return (entries,(data["metadata"] as? Object)?["nextCursor"] as? String ?? "")
    }
    static func checkedArguments(_ text:String) throws -> String {
        guard text.utf8.count<=16000 else{throw Failure.invalid}
        func object(_ value:String)->Bool {
            (try? JSONSerialization.jsonObject(with:Data(value.utf8))) is Object
        }
        if object(text){return text}
        let fixed=text.replacingOccurrences(of:"“",with:"\"").replacingOccurrences(of:"”",with:"\"")
        guard object(fixed) else{throw Failure.invalid}
        return fixed
    }
    func run(tool:String?=nil,arguments:String="{}") async throws -> ([Tool],String) {
        var session:String?,version:String?
        func send(_ method:String,_ params:Object) async throws -> Object {
            let id=UUID().uuidString
            var payload:Object=["jsonrpc":"2.0","method":method,"params":params]
            let notify=method=="notifications/initialized"
            if !notify{payload["id"]=id}
            var req=URLRequest(url:url,timeoutInterval:15)
            req.httpMethod="POST"
            req.setValue("application/json, text/event-stream",forHTTPHeaderField:"Accept")
            req.setValue("application/json",forHTTPHeaderField:"Content-Type")
            if !token.isEmpty{req.setValue("Bearer "+token,forHTTPHeaderField:"Authorization")}
            req.setValue(session,forHTTPHeaderField:"Mcp-Session-Id")
            req.setValue(version,forHTTPHeaderField:"MCP-Protocol-Version")
            req.httpBody=try JSONSerialization.data(withJSONObject:payload)
            let (bytes,res)=try await transport.bytes(for:req)
            defer{bytes.task.cancel()}
            guard let http=res as? HTTPURLResponse,(200..<300).contains(http.statusCode) else{throw Failure.invalid}
            if notify{return [:]}
            if method=="initialize"{session=http.value(forHTTPHeaderField:"Mcp-Session-Id")}
            func decode(_ data:Data)throws -> Object? {
                guard let message=try JSONSerialization.jsonObject(with:data) as? Object else{throw Failure.invalid}
                if message["id"] as? String != id{return nil}
                guard let result=message["result"] as? Object else{throw Failure.invalid}
                return result
            }
            var data=Data(),size=0
            if http.mimeType=="text/event-stream" {
                for try await line in bytes.lines {
                    size+=line.utf8.count
                    guard size<=2_000_000 else{throw Failure.invalid}
                    if line.hasPrefix("data:") {
                        data.append(contentsOf:line.dropFirst(5).utf8)
                        if let result=try? decode(data){return result}
                        if (try? JSONSerialization.jsonObject(with:data)) != nil{data.removeAll()}
                    }
                }
            }else{
                for try await byte in bytes {guard data.count<2_000_000 else{throw Failure.invalid};data.append(byte)}
                if let result=try decode(data){return result}
            }
            throw Failure.invalid
        }
        let initial=try await send("initialize",["protocolVersion":"2025-06-18","capabilities":Object(),"clientInfo":["name":"ViviBot","version":"1.0.2"]])
        guard let negotiated=initial["protocolVersion"] as? String,["2025-03-26","2025-06-18","2025-11-25"].contains(negotiated) else{throw Failure.invalid}
        version=negotiated
        _=try await send("notifications/initialized",[:])
        if let tool {
            guard arguments.utf8.count<=16000,let args=try JSONSerialization.jsonObject(with:Data(arguments.utf8)) as? Object else{throw Failure.invalid}
            let result=try await send("tools/call",["name":tool,"arguments":args])
            guard let content=result["content"] as? [Object] else{throw Failure.invalid}
            let text=content.compactMap{$0["text"] as? String}.map { raw -> String in
                guard let value=try? JSONSerialization.jsonObject(with:Data(raw.utf8)) as? Object,
                      let rows=value["results"] as? [Object],!rows.isEmpty,
                      rows.allSatisfy({$0["title"] is String && $0["content"] is String}) else{return raw}
                return rows.map{row in ["title","content","contentUrl"].compactMap{row[$0] as? String}.joined(separator:"\n")}.joined(separator:"\n\n")
            }.joined(separator:"\n")
            return ([],(result["isError"] as? Bool==true ? "⚠ ":"")+String(text.prefix(12000)))
        }
        var tools=[Tool](),cursor="",seen=Set<String>()
        repeat{
            guard seen.count<20,seen.insert(cursor).inserted else{throw Failure.invalid}
            let result=try await send("tools/list",cursor.isEmpty ? [:]:["cursor":cursor])
            guard let rows=result["tools"] as? [Object] else{throw Failure.invalid}
            for row in rows{
                guard let name=row["name"] as? String else{continue}
                let schema=try JSONSerialization.data(withJSONObject:row["inputSchema"] as? Object ?? [:],options:.prettyPrinted)
                tools.append(Tool(id:name,detail:(row["description"] as? String ?? "")+"\n"+String(decoding:schema.prefix(8000),as:UTF8.self)))
            }
            cursor=result["nextCursor"] as? String ?? ""
        }while !cursor.isEmpty
        return (tools,"")
    }
}

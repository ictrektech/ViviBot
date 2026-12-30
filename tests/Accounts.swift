import Foundation

final class AccountFixture: URLProtocol {
    static var hasAccount=false
    static var offline=false
    override class func canInit(with request:URLRequest)->Bool{true}
    override class func canonicalRequest(for request:URLRequest)->URLRequest{request}
    override func stopLoading(){}
    override func startLoading(){
        let url=request.url!,key=request.value(forHTTPHeaderField:"Authorization")
        let json:String
        if url.host=="api.github.com" {
            precondition(key=="Bearer delegated" || key=="Bearer direct-only")
            json=#"[{"full_name":"example/repo"}]"#
        }else{
            precondition(url.host=="console.ictrek.com")
            if Self.offline{client?.urlProtocol(self,didFailWithError:URLError(.notConnectedToInternet));return}
            let root="/api/v1/vivi/connections"
            precondition(url.path.hasPrefix(root))
            let row=#"{"id":"one","source":"direct","provider":"github","displayName":"Demo","state":"ready","revision":"1"}"#
            switch request.httpMethod {
            case "GET":json=Self.hasAccount && key=="Bearer a" ? "{\"connections\":[\(row),\(row)]}" : #"{"connections":[]}"#
            case "PUT":
                precondition(key=="Bearer a" && url.path==root+"/one")
                precondition(request.value(forHTTPHeaderField:"Idempotency-Key") != nil)
                Self.hasAccount=true;json="{}"
            case "DELETE":
                precondition(request.value(forHTTPHeaderField:"If-Match")=="1")
                Self.hasAccount=false;json="{}"
            case "POST":
                precondition(url.path==root+"/one/grants")
                json=#"{"provider":"github","connectionId":"one","accessToken":"delegated","expiresIn":60}"#
            default:fatalError()
            }
        }
        client?.urlProtocol(self,didReceive:HTTPURLResponse(url:url,statusCode:200,httpVersion:nil,headerFields:nil)!,cacheStoragePolicy:.notAllowed)
        client?.urlProtocol(self,didLoad:Data(json.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
}
@main struct AccountsCheck {
    static func main() async throws{
        let fixed=try MCP.checkedArguments("{“query”:”Azure Functions”}")
        precondition(fixed == #"{"query":"Azure Functions"}"#)
        let original=#"{"query":"保留“引号”"}"#
        let intact=try MCP.checkedArguments(original)
        precondition(original==intact)
        precondition((try? MCP.checkedArguments("[0]"))==nil)
        let config=URLSessionConfiguration.ephemeral
        config.protocolClasses=[AccountFixture.self]
        let session=URLSession(configuration:config)
        let a=AccountAPI(access:"a",transport:session),b=AccountAPI(access:"b",transport:session)
        let item=AppAccount(id:"one",provider:"github",label:"Demo",token:"direct-only")
        let local=try await item.preview(using:item.token,transport:session)
        try await a.share(item)
        let first=try await a.connections(),other=try await b.connections()
        precondition(first.count==1 && other.isEmpty && first[0].token.isEmpty)
        let grant=try await a.grant(first[0])
        let cloud=try await first[0].preview(using:grant,transport:session)
        precondition(local==cloud && local==["example/repo"])
        AccountFixture.offline=true
        do{_=try await a.connections();fatalError()}catch{}
        AccountFixture.offline=false
        try await a.remove(first[0])
        let final=try await a.connections()
        precondition(final.isEmpty)
        print("PASS native direct, grant, deduplication, isolation, offline recovery and revocation")
        if CommandLine.arguments.contains("--public-mcp"){try await publicMCP()}
    }
}

extension AccountsCheck {
    static func publicMCP() async throws {
        let service=try MCP("https://learn.microsoft.com/api/mcp","")
        let tools=try await service.run().0
        precondition(tools.contains{$0.id=="microsoft_docs_search"})
        let text=try await service.run(tool:"microsoft_docs_search",arguments:#"{"query":"Azure Functions"}"#).1
        precondition(text.contains("Azure"))
        print("PASS Microsoft Learn public MCP search",tools.count)
    }
}

import Foundation

final class Fixture:URLProtocol {
    override class func canInit(with request:URLRequest) -> Bool {true}
    override class func canonicalRequest(for request:URLRequest) -> URLRequest {request}
    override func stopLoading() {}
    override func startLoading() {
        let url=request.url!
        precondition(request.value(forHTTPHeaderField:"Authorization")=="Bearer fixture")
        precondition(url.scheme=="https" && ["api.open.bot","example.org"].contains(url.host))
        if url.path.hasSuffix("/pin") || url.path.hasSuffix("/decide") {
            precondition(request.httpMethod=="POST" && request.value(forHTTPHeaderField:"Idempotency-Key") != nil)
        } else {precondition(request.httpMethod=="GET")}
        let json:String
        switch url.path {
        case "/api/v2/organizations/demo/bots":
            json=url.query==nil ? #"{"bots":[{"id":"one"}],"nextCursor":"next"}"# : #"{"bots":[{"id":"two","pinned":true}]}"#
        case "/api/v2/organizations/demo/bots/one/pin":
            json=#"{"bot":{"id":"one","pinned":true}}"#
        case "/api/v2/organizations/demo/people/me/approvals/request/decide":
            json=#"{"id":"request","decision":"deny"}"#
        case "/api/v2/organizations/demo/artifacts/file/content":
            json=#"{"artifactId":"file","content":{"markdown":"draft"}}"#
        case "/api/v2/organizations/demo/computers/assistant":
            json=#"{"botId":"assistant","state":"ready"}"#
        case "/api/v2/organizations/demo/computers/wrong":
            json=#"{"botId":"another","state":"ready"}"#
        case "/api/v2/organizations/demo/conversations/work/messages":
            precondition(url.query=="botId=assistant")
            json=#"{"messages":[{"role":"bot","text":"partial","status":"running"},{"role":"bot","text":"answer","status":"completed"},{"role":"person","text":"question","status":"completed"}]}"#
        case "/api/v2/organizations/demo/conversations/group/messages":
            precondition(url.query==nil)
            json=#"{"messages":[]}"#
        default: fatalError("Unexpected route")
        }
        client?.urlProtocol(self,didReceive:HTTPURLResponse(url:url,statusCode:200,httpVersion:nil,headerFields:nil)!,cacheStoragePolicy:.notAllowed)
        client?.urlProtocol(self,didLoad:Data(json.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
}

@main struct Check {
    static func main() async throws {
        let configuration=URLSessionConfiguration.ephemeral
        configuration.protocolClasses=[Fixture.self]
        let session=URLSession(configuration:configuration)
        for origin in [Endpoint.openBot.initial,"https://example.org"] {
            var c=Connection(.openBot)
            c.origin=origin;c.org="demo";c.target="work";c.token="fixture";c.botId="assistant"
            func client()->Client {Client(engine:.openBot,config:c,transport:session)}
            let bots=try await client().openBotPages("bots",key:"bots")
            precondition(bots.count==2 && bots.first?["id"] as? String=="two")
            _=try await client().workspaceAction("pin",id:"one")
            _=try await client().workspaceAction("deny",id:"request")
            let draft=try await client().workspaceAction("content",id:"file")
            precondition(draft["markdown"] as? String=="draft")
            do {_ = try await client().workspaceAction("unsupported",id:"request");fatalError("unexpected decision")}catch Failure.invalid{}
            let state=try await client().computerState()
            let messages=try await client().recentMessages()
            precondition(state == .ready && messages.count==2 && messages.first!.text.hasSuffix("question") && messages.last!.text=="answer")
            c.botId="wrong"
            do {_ = try await client().computerState(); fatalError("cross-Bot status")} catch Failure.unknown {}
            c.botId="";c.target="group"
            let empty=try await client().recentMessages()
            precondition(empty.isEmpty)
            do {_ = try await client().computerState(); fatalError("unexpected group query")} catch Failure.invalid {}
        }
        print("OpenBot hosted and self-hosted fixtures passed")
    }
}

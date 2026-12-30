import Foundation

final class StreamingFixture: URLProtocol {
    static var complete=false
    override class func canInit(with request:URLRequest)->Bool {true}
    override class func canonicalRequest(for request:URLRequest)->URLRequest {request}
    override func stopLoading(){}
    override func startLoading(){
        let url=request.url!
        let catalog=url.path.hasSuffix("/models")
        let mime=catalog ? "application/json":"text/event-stream"
        client?.urlProtocol(self,didReceive:HTTPURLResponse(url:url,statusCode:200,httpVersion:nil,headerFields:["Content-Type":mime])!,cacheStoragePolicy:.notAllowed)
        if catalog {
            client?.urlProtocol(self,didLoad:Data(#"{"data":[{"id":"sample","status":"active","protocols":["openai.chat"]}]}"#.utf8))
        } else {
            for word in ["你好","世界"] {
                let bytes=Data("data: {\"choices\":[{\"delta\":{\"content\":\"\(word)\"}}]}\r\n\r\n".utf8)
                client?.urlProtocol(self,didLoad:bytes.dropLast(6))
                client?.urlProtocol(self,didLoad:bytes.suffix(6))
                Thread.sleep(forTimeInterval:0.2)
            }
            Self.complete=true
            client?.urlProtocol(self,didLoad:Data("data: [DONE]\n\n".utf8))
        }
        client?.urlProtocolDidFinishLoading(self)
    }
}
@main struct StreamingCheck {
    @MainActor static func main() async throws {
        let session=URLSessionConfiguration.ephemeral
        session.protocolClasses=[StreamingFixture.self]
        var config=Connection(.mesh)
        config.token="fixture"
        config.target="sample"
        let client=Client(engine:.mesh,config:config,transport:URLSession(configuration:session))
        var snapshots=[String]()
        let (result,_)=try await client.send("hello",lines:[Line(mine:true,text:"hello")],previous:nil){ text in
            guard !StreamingFixture.complete else {print("buffered");exit(1)}
            snapshots.append(text)
        }
        guard snapshots==["你好","你好世界"] && result=="你好世界" else {print("unexpected snapshots",snapshots.count);exit(1)}
        print("PASS two visible snapshots before completion and final text matches")
    }
}

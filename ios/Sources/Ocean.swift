import SwiftUI

extension View {
    @ViewBuilder func seaGlass(_ radius: CGFloat, interactive: Bool = false) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        if #available(iOS 26, *) {
            glassEffect(interactive ? .regular.interactive() : .regular, in: shape)
        } else {
            background(.regularMaterial, in: shape)
        }
    }
}

struct Ocean: View {
    @Environment(\.colorScheme) var scheme
    var body: some View {
        let dark = scheme == .dark
        ZStack {
            LinearGradient(colors: dark ? [Color(.black), Color(red:0.02,green:0.15,blue:0.28)] :
                [Color(red:0.72,green:0.87,blue:1),.white, Color(red:0.77,green:0.95,blue:1)],
                startPoint:.topLeading,endPoint:.bottomTrailing)
            Canvas { context, size in
                let w = size.width, h = size.height
                for i in 0..<4 {
                    let base = h * (0.42 + CGFloat(i)*0.11)
                    var wave = Path()
                    wave.move(to: CGPoint(x:0,y:base))
                    wave.addCurve(to:CGPoint(x:w,y:base-h*0.07),
                        control1:CGPoint(x:w*0.45,y:base+(i.isMultiple(of:2) ? -1 : 1)*h*0.24),
                        control2:CGPoint(x:w*0.65,y:base+h*0.22))
                    wave.addLine(to:CGPoint(x:w,y:h))
                    wave.addLine(to:CGPoint(x:0,y:h))
                    wave.closeSubpath()
                    context.fill(wave, with:.linearGradient(Gradient(colors:[
                        (i.isMultiple(of:2) ? Color.cyan : Color.blue).opacity(dark ? 0.12 : 0.19),
                        Color.white.opacity(dark ? 0.02 : 0.32)]),
                        startPoint:CGPoint(x:0,y:base),endPoint:CGPoint(x:w,y:h)))
                }
            }
        }.ignoresSafeArea().allowsHitTesting(false)
    }
}

extension Endpoint {
    var symbol: String {
        switch self {
        case .vos: "externaldrive.connected.to.line.below"
        case .mesh: "square.stack.3d.up"
        case .openBot: "bubble.left.and.bubble.right"
        case .zen: "sparkles"
        }
    }
    var instructions: String {
        switch self {
        case .vos: t("Open ViviBot on your NAS. Pair with its HTTPS address and device token.","在 NAS 上打开 ViviBot，用 HTTPS 地址和设备令牌配对。")
        case .mesh: t("Import your Token Mesh key and choose a chat model.","导入 Token Mesh 密钥，选择一个对话模型。")
        case .openBot: t("Enter your OpenBot workspace and conversation details to continue.","填写 OpenBot 工作区和对话信息，继续已有对话。")
        case .zen: t("Use your OpenCode key to choose a free chat model.","用 OpenCode 密钥选择免费问答模型。")
        }
    }
}

struct Welcome: View {
    let height: CGFloat
    var compact: Bool { height < 505 }
    let engine: Endpoint
    let connected: Bool
    let setup: () -> Void
    let select: (String) -> Void
    @Environment(\.dynamicTypeSize) var type
    private var intro: some View {
        VStack(spacing:compact ? 7 : 14) {
            Mascot().scaleEffect(compact ? 0.60 : 1).frame(height:compact ? 60 : 96).shadow(color:.blue.opacity(0.2),radius:16,y:10)
            Text(t("Hi, I’m ViviBot","你好，我是 ViviBot")).font(compact ? .title3.bold() : .title.bold())
            Text(connected ? t("What’s on your mind?","今天想聊点什么？") : engine.instructions)
                .font(compact ? .subheadline : .body).foregroundStyle(.secondary).multilineTextAlignment(.center)
                .fixedSize(horizontal:false,vertical:true).frame(maxWidth:330)
            if !connected {
                Button(action:setup) {
                    Label(t("Connect ","连接 ") + (engine == .vos ? "VOS" : engine.rawValue),systemImage:engine.symbol)
                        .font(.headline).padding(.horizontal,20).padding(.vertical,14)
                        .foregroundStyle(.white).background(Color(red:0.02,green:0.35,blue:0.78),in:Capsule())
                }.buttonStyle(.plain)
            }
        }.frame(maxWidth:.infinity)
    }
    private var ideas: some View {
        VStack(alignment:.leading,spacing:compact ? 6 : 12) {
            Text(t("Try a prompt","试试这样问")).font(.subheadline.weight(.semibold)).foregroundStyle(.secondary).padding(.leading,12)
            suggestion("calendar",t("Plan my week","安排本周计划"),t("Help me plan this week. Ask about my priorities first.","帮我安排这周的工作，先问我有哪些优先事项。"))
            suggestion("envelope",t("Draft an email","起草一封邮件"),t("Help me draft a follow-up email after a meeting.","帮我起草一封会后跟进邮件。"))
            suggestion("text.alignleft",t("Summarize notes","整理笔记"),t("Summarize these notes and list the next steps: ","请概括下面的笔记，列出下一步要做的事："))
        }.frame(maxWidth:420)
    }
    private func suggestion(_ icon:String,_ title:String,_ prompt:String) -> some View {
        Button { select(prompt) } label: {
            HStack(spacing:14) {
                Image(systemName:icon).frame(width:24).foregroundStyle(.tint)
                Text(title).foregroundStyle(.primary)
                Spacer()
                Image(systemName:"arrow.up.left").foregroundStyle(.secondary).font(.footnote)
            }.padding(.horizontal,18).padding(.vertical,compact ? 11 : 16).contentShape(Rectangle())
        }.buttonStyle(.plain).seaGlass(24,interactive:true)
    }
    var body: some View {
        ViewThatFits(in:.horizontal) {
            if !type.isAccessibilitySize {
                HStack(spacing:28) {
                    intro.frame(minWidth:300)
                    ideas.frame(minWidth:260)
                }.padding(.top,max(8,(height - 340)*0.42))
            }
            VStack(spacing:compact ? 12 : 36) { intro; ideas }.padding(.top,max(0,(height - 550)*0.32))
        }
    }
}

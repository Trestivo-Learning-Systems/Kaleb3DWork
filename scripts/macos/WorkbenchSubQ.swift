// Developer-only build helper. One dedicated login Keychain item, no key export command.
// No URL, model, HTTP header, tool call or executable can be supplied by the caller.
import Foundation
import Security

func fail(_ reason: String) -> Never {
    FileHandle.standardError.write(Data((reason + "\n").utf8))
    exit(1)
}

let testEntry: [String:Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "Kaleb3DWork · SubQ build tests",
    kSecAttrAccount as String: "workbench-build-v1",
    kSecAttrSynchronizable as String: false
]

func credential(interactive: Bool) -> String {
    if !interactive {
        guard SecKeychainSetUserInteractionAllowed(false) == errSecSuccess else {
            fail("Could not disable interactive Keychain prompts.")
        }
    }
    var query: [String:Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "Kaleb3DWork · Subquadratic API",
        kSecAttrAccount as String: "subq-savant",
        kSecAttrSynchronizable as String: false,
        kSecReturnData as String: true,
        kSecMatchLimit as String: kSecMatchLimitOne
    ]
    if !interactive {
        query = testEntry
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
    }
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    guard status == errSecSuccess, let data = result as? Data, (6...2048).contains(data.count),
        data.allSatisfy({$0 > 32 && $0 < 127}), let value = String(data:data, encoding:.utf8) else {
        fail("Keychain access unavailable (\(status)). Unlock this Mac or authorize WorkbenchSubQ.")
    }
    return value
}

final class FixedHost: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

func write(_ result: [String:Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject:result) else { fail("Reply unavailable.") }
    FileHandle.standardOutput.write(data)
}
func runTest() {
    let input = FileHandle.standardInput.readDataToEndOfFile()
    guard input.count <= 4000000,
        let body = try? JSONSerialization.jsonObject(with:input) as? [String:Any],
        Set(body.keys) == Set(["model","reasoning_effort","max_tokens","response_format","messages"]),
        body["model"] as? String == "subq-savant-1.5",
        body["reasoning_effort"] as? String == "low",
        let limit = body["max_tokens"] as? Int, (1...24000).contains(limit),
        body["response_format"] as? [String:String] == ["type":"json_object"],
        let messages = body["messages"] as? [[String:Any]], messages.count == 2,
        messages[0]["role"] as? String == "system", messages[1]["role"] as? String == "user",
        let system = messages[0]["content"] as? String, system.count <= 12000,
        let parts = messages[1]["content"] as? [[String:Any]], (1...4).contains(parts.count),
        parts.allSatisfy({ part in
            if part["type"] as? String == "text" {return part["text"] is String}
            guard part["type"] as? String == "image_url", let image = part["image_url"] as? [String:String],
                let url = image["url"] else {return false}
            return url.hasPrefix("data:image/jpeg;base64,") || url.hasPrefix("data:image/png;base64,")
        }) else { fail("Invalid Workbench test request.") }
    let token = credential(interactive: false)
    var req = URLRequest(url:URL(string:"https://api.subq.ai/v1/chat/completions")!)
    req.httpMethod = "POST"
    req.httpBody = input
    req.timeoutInterval = 255
    req.setValue("application/json", forHTTPHeaderField:"Content-Type")
    req.setValue("Bearer " + token, forHTTPHeaderField:"Authorization")
    let config = URLSessionConfiguration.ephemeral
    config.httpCookieStorage = nil
    config.urlCache = nil
    config.urlCredentialStorage = nil
    config.timeoutIntervalForResource = 260
    let session = URLSession(configuration: config, delegate:FixedHost(), delegateQueue:nil)
    session.dataTask(with:req) { data,response,error in
        guard let status = (response as? HTTPURLResponse)?.statusCode else {fail("SubQ connection failed.")}
        guard status == 200 else {write(["status":status]);exit(0)}
        guard let data = data, data.count <= 4000000,
           let reply = try? JSONSerialization.jsonObject(with:data) as? [String:Any],
           let choices = reply["choices"] as? [[String:Any]], let first = choices.first,
           let reason = first["finish_reason"] as? String,
           ["stop","length","content_filter"].contains(reason) else { fail("Unsupported SubQ response.") }
        let usage = reply["usage"] as? [String:Any]
        let content = (first["message"] as? [String:Any])?["content"] as? String ?? ""
        guard !content.contains(token), content.utf8.count <= 200000 else { fail("Unexpected service data.") }
        write(["status":status, "finish":reason,"tokens":usage?["completion_tokens"] as? Int ?? 0,
               "content":content])
        exit(0)
    }.resume()
    dispatchMain()
}

guard CommandLine.arguments.count == 2 else { fail("Choose authorize, check or test.") }
switch CommandLine.arguments[1] {
case "authorize":
    let token = credential(interactive:true)
    var add = testEntry
    add[kSecAttrLabel as String] = "Kaleb3DWork · SubQ build tests"
    add[kSecValueData as String] = Data(token.utf8)
    add[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    let status = SecItemAdd(add as CFDictionary,nil)
    if status == errSecDuplicateItem {
        guard credential(interactive:false) == token else {fail("Existing build entry differs. No changes made.")}
    } else if status != errSecSuccess {fail("Could not store build credential (\(status)).")}
    guard credential(interactive:false) == token else {fail("Build credential unavailable.")}
    print("Build entry ready. Run check to confirm persistent access.")
case "check":
    _ = credential(interactive:false)
    print("WorkbenchSubQ verified noninteractive Keychain access.")
case "test": runTest()
default: fail("Unknown action.")
}

// Local developer utility. Only a public key or signature is written to stdout.
import Foundation
import CryptoKit
import Security

func fail(_ reason: String) -> Never {
    FileHandle.standardError.write(Data((reason + "\n").utf8))
    exit(1)
}
let mode = CommandLine.arguments.dropFirst().first ?? ""
guard ["init", "public", "sign"].contains(mode) else {fail("Choose init, public or sign")}
let query: [String:Any] = [
    kSecClass as String:kSecClassGenericPassword,
    kSecAttrService as String:"Kaleb3DWork · Release signatures",
    kSecAttrAccount as String:"github-update-v1",
    kSecAttrSynchronizable as String:false
]
var lookup = query
lookup[kSecReturnData as String] = true
lookup[kSecMatchLimit as String] = kSecMatchLimitOne
var result: CFTypeRef?
var status = SecItemCopyMatching(lookup as CFDictionary, &result)
if status == errSecItemNotFound && mode == "init" {
    let key = Curve25519.Signing.PrivateKey()
    var add = query
    add[kSecValueData as String] = key.rawRepresentation
    add[kSecAttrLabel as String] = "Kaleb3DWork · GitHub update signer"
    add[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    guard SecItemAdd(add as CFDictionary,nil) == errSecSuccess else {fail("Could not create the release key")}
    status = SecItemCopyMatching(lookup as CFDictionary,&result)
}
guard status == errSecSuccess, let data = result as? Data, let key = try? Curve25519.Signing.PrivateKey(rawRepresentation:data) else {fail("Release key unavailable. Check this Mac's login keychain.")}
if mode == "sign" {
    let message=FileHandle.standardInput.readDataToEndOfFile()
    guard message.count <= 4096, message.starts(with:Data("Kaleb3DWork/Windows-x64/v1\n".utf8)), let signed=try? key.signature(for:message) else {fail("Expected a Windows update manifest")}
    print(signed.base64EncodedString())
} else {
    print(key.publicKey.rawRepresentation.base64EncodedString())
}

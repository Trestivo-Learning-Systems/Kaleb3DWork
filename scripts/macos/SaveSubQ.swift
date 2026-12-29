// macOS developer machine only. Input is a private pipe. No credentials in argv, files or output.
import Foundation
import Security
let query:[String:Any] = [
  kSecClass as String: kSecClassGenericPassword,
  kSecAttrService as String: "Kaleb3DWork · Subquadratic API",
  kSecAttrAccount as String: "subq-savant",
  kSecAttrSynchronizable as String: false
]
let input = FileHandle.standardInput.readDataToEndOfFile()
guard (6...2048).contains(input.count),input.allSatisfy({$0>32 && $0<127}) else {exit(3)}
var item=query
item[kSecAttrLabel as String] = "Kaleb3DWork · Subquadratic API"
item[kSecValueData as String] = input
let status = SecItemAdd(item as CFDictionary,nil)
guard status == errSecSuccess || status == errSecDuplicateItem else {print("Keychain status \(status)");exit(4)}
var lookup=query
lookup[kSecReturnData as String] = true
lookup[kSecMatchLimit as String] = kSecMatchLimitOne
var saved:CFTypeRef?
let check=SecItemCopyMatching(lookup as CFDictionary, &saved)
guard check==errSecSuccess,let savedBytes=saved as? Data,savedBytes == input else {print("Verification failed");exit(5)}
print("Verified in Keychain")

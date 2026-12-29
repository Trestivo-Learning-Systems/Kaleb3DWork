# Workbench drawing tests on the build Mac

The Windows app, installer, normal builds and test suite never use the Mac test key. The optional developer helper makes a paid request only when explicitly invoked. It is separate from the updater signing tool.

The provisioned executable lives at `.local/subq/WorkbenchSubQ` on the build Mac. Preserve this binary. A new build can require fresh Keychain permission. To verify access without sending a request or opening a password dialog, run the following from the project root.

```sh
codesign --verify --strict .local/subq/WorkbenchSubQ
.local/subq/WorkbenchSubQ check
```

For an approved live check with public test text, use `node --import tsx scripts/macos/subq-test.mts --live "a yellow toy boat"`. Only the response status, elapsed time, token count and validation result are printed. The helper uses the fixed SubQ Chat Completions URL, Savant 1.5, low reasoning and a bounded JSON request. It rejects redirects. Only use nonsensitive sample text and pictures.

### Provisioning and removal

The helper’s `authorize` operation reads the existing development credential and creates a separate local, nonsynchronizing login Keychain entry named **Kaleb3DWork · SubQ build tests**. This is a one-time copy. Changing the original key does not update the copy. A user or process with access to this unlocked Mac account can use the helper to consume credits. Apply provider limits.

To retire access, remove the **build tests** item in Keychain Access and confirm that `check` fails. Rotate or revoke the credential at the provider to invalidate all copies. For a replacement, update the original development entry separately, remove the old build entry and rerun `authorize` with the trusted binary. No key belongs in a command line, file, application bundle or Git repository.

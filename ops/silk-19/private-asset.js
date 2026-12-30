// Shared by the static preflight and the Worker, including legacy public paths.
export function privateAsset(path) {
  return /^\/(?:sage-tee|taupe-shorts|ivory-sweatshirt)-3d\.webp$/i.test(path)
    || /^\/garment-credits\.txt\/?$/i.test(path)
    || /(?:^|\/)\.(?:git|svn|hg|env(?:\.[\w.-]+)?|dev\.vars(?:\.[\w.-]+)?|npmrc|netrc)(?:\/|$)/i.test(path)
    || /^\/(?:backups?|db-backups?)(?:\/|$)/i.test(path)
    || /(?:^|\/)(?:id_rsa|id_ed25519)(?:\/|$)/i.test(path)
    || /\.(?:[cm]?js\.map|css\.map|pem|key|p12|pfx|jks|keystore|sql|bak|dump|sqlite3?)(?:\.(?:gz|zip|bz2|xz))?\/?$/i.test(path);
}

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "crypto"

// AES-256-GCM encryption for sensitive fields at rest (device unlock codes).
// The key is derived from JWT_SECRET so no new env var/deploy is required.
// Stored format: "v1:<iv b64>:<authTag b64>:<ciphertext b64>".

const PREFIX = "v1"
const FIXED_SALT = "bench-device-cred-v1" // static salt is fine: key strength comes from JWT_SECRET

let cachedKey: Buffer | null = null
function getKey(): Buffer {
  if (cachedKey) return cachedKey
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error("JWT_SECRET env var is not set")
  cachedKey = scryptSync(secret, FIXED_SALT, 32)
  return cachedKey
}

export function isEncrypted(value: string): boolean {
  return value.startsWith(PREFIX + ":")
}

export function encrypt(plaintext: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()])
  const tag = cipher.getAuthTag()
  return [PREFIX, iv.toString("base64"), tag.toString("base64"), ciphertext.toString("base64")].join(":")
}

/**
 * Decrypt a stored value. Values without the v1: prefix are treated as legacy
 * plaintext and returned unchanged, so pre-encryption rows still display.
 */
export function decrypt(stored: string): string {
  if (!isEncrypted(stored)) return stored
  const parts = stored.split(":")
  if (parts.length !== 4) return stored
  const [, ivB64, tagB64, dataB64] = parts
  try {
    const decipher = createDecipheriv("aes-256-gcm", getKey(), Buffer.from(ivB64, "base64"))
    decipher.setAuthTag(Buffer.from(tagB64, "base64"))
    const plaintext = Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()])
    return plaintext.toString("utf8")
  } catch {
    return "" // tampered or wrong key — fail closed rather than leak ciphertext
  }
}

// Convenience for nullable DB fields.
export function encryptNullable(value: string | null | undefined): string | null {
  if (value == null || value === "") return null
  return encrypt(value)
}
export function decryptNullable(value: string | null | undefined): string | null {
  if (value == null || value === "") return null
  return decrypt(value)
}

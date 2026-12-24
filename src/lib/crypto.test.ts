import { describe, it, expect, beforeAll } from "vitest"
import { encrypt, decrypt, isEncrypted, encryptNullable, decryptNullable } from "./crypto"

beforeAll(() => {
  process.env.JWT_SECRET = "test-secret-for-crypto-roundtrip"
})

describe("crypto round-trip", () => {
  it("encrypts and decrypts back to the original", () => {
    const secret = "iPhone PIN: 1234"
    const enc = encrypt(secret)
    expect(enc).not.toBe(secret)
    expect(isEncrypted(enc)).toBe(true)
    expect(decrypt(enc)).toBe(secret)
  })

  it("produces different ciphertext each time (random IV)", () => {
    expect(encrypt("same")).not.toBe(encrypt("same"))
  })

  it("treats un-prefixed values as legacy plaintext", () => {
    expect(isEncrypted("plain text")).toBe(false)
    expect(decrypt("plain text")).toBe("plain text")
  })

  it("fails closed on tampered ciphertext", () => {
    const enc = encrypt("secret")
    const tampered = enc.slice(0, -4) + "AAAA"
    expect(decrypt(tampered)).toBe("")
  })

  it("handles nullable helpers", () => {
    expect(encryptNullable(null)).toBeNull()
    expect(encryptNullable("")).toBeNull()
    expect(decryptNullable(null)).toBeNull()
    const enc = encryptNullable("hi")
    expect(decryptNullable(enc)).toBe("hi")
  })
})

package auth

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"strings"
	"unicode/utf8"

	"golang.org/x/crypto/argon2"
)

const (
	MinPasswordLength = 5
	MaxPasswordBytes  = 1024
	memoryKiB         = 19 * 1024
	iterations        = 2
	parallelism       = 1
	saltSize          = 16
	hashSize          = 32
	passwordPrefix    = "$argon2id$v=19$m=19456,t=2,p=1$"
)

func ValidNewPassword(password string) bool {
	return len(password) <= MaxPasswordBytes && utf8.RuneCountInString(password) >= MinPasswordLength
}

func HashPassword(password string) string {
	var salt [saltSize]byte
	rand.Read(salt[:])
	hash := passwordKey(password, salt[:])
	return passwordPrefix + base64.RawStdEncoding.EncodeToString(salt[:]) + "$" + base64.RawStdEncoding.EncodeToString(hash)
}

func VerifyPassword(password, encoded string) bool {
	if len(password) > MaxPasswordBytes {
		return false
	}

	fields, hasPrefix := strings.CutPrefix(encoded, passwordPrefix)
	saltText, hashText, hasSeparator := strings.Cut(fields, "$")
	encoding := base64.RawStdEncoding.Strict()
	if !hasPrefix || !hasSeparator || len(saltText) != encoding.EncodedLen(saltSize) ||
		len(hashText) != encoding.EncodedLen(hashSize) {
		// Spend the same hashing work for unknown users and disabled password records.
		passwordKey(password, make([]byte, saltSize))
		return false
	}
	salt, saltErr := encoding.DecodeString(saltText)
	want, hashErr := encoding.DecodeString(hashText)
	if saltErr != nil || hashErr != nil {
		passwordKey(password, make([]byte, saltSize))
		return false
	}
	return subtle.ConstantTimeCompare(passwordKey(password, salt), want) == 1
}

func passwordKey(password string, salt []byte) []byte {
	return argon2.IDKey([]byte(password), salt, iterations, memoryKiB, parallelism, hashSize)
}

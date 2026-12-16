"""
Accounts + encryption for the static (GitHub Pages) site.

GitHub Pages cannot run server code, so access control is done with encryption:
  * every project gets a random AES-256 key (project_keys.json, kept on this PC only)
  * every data file of a project is encrypted with that key before it is published
  * every user's password is turned into a key (PBKDF2); the keys of the projects
    mapped to that user are encrypted with it and stored in manifest.json
A browser can only decrypt the projects whose keys it can unlock with the user's password.

users.json and project_keys.json never leave this PC (.gitignore). Passwords themselves are
not stored anywhere; users.json holds only a salt and the derived key.
"""
import hashlib, hmac, json, os, secrets
from pathlib import Path
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ROOT = Path(__file__).resolve().parent
USERS_FILE = ROOT / "users.json"
KEYS_FILE = ROOT / "project_keys.json"
KDF_ITER = 200_000
MAGIC = b"CIE1"          # marks an encrypted data file: MAGIC + 12-byte IV + AES-GCM ciphertext


def _read(path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def _write(path, obj):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(path)


def load_users():
    return _read(USERS_FILE, {"users": {}})


def save_users(db):
    _write(USERS_FILE, db)


def derive_kek(password, salt_hex):
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), KDF_ITER, 32)


def set_password(user_record, password):
    salt = secrets.token_hex(16)
    user_record["kdf_salt"] = salt
    user_record["kek"] = derive_kek(password, salt).hex()


def user_id(name):
    """Public identifier in manifest.json (user names are not published in clear text)."""
    return hashlib.sha256(name.strip().lower().encode("utf-8")).hexdigest()


def project_key(pname, keys):
    if pname not in keys:
        keys[pname] = secrets.token_hex(32)
    return bytes.fromhex(keys[pname])


def load_keys():
    return _read(KEYS_FILE, {})


def save_keys(keys):
    _write(KEYS_FILE, keys)


def encrypt_file_bytes(data, key):
    # Deterministic IV (HMAC of content): identical data -> identical file, so unchanged reports
    # do not create new git commits. Acceptable here because each (key, content) pair is unique.
    iv = hmac.new(key, data, hashlib.sha256).digest()[:12]
    return MAGIC + iv + AESGCM(key).encrypt(iv, data, None)


def wrap_for_user(user_record, payload):
    kek = bytes.fromhex(user_record["kek"])
    iv = os.urandom(12)
    blob = AESGCM(kek).encrypt(iv, json.dumps(payload, separators=(",", ":")).encode("utf-8"), None)
    return {"salt": user_record["kdf_salt"], "iter": KDF_ITER, "iv": iv.hex(), "blob": blob.hex()}

"""Models for encrypted file storage and cryptographic metadata."""

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class EncryptionAlgorithm(str, Enum):
    """Supported client-side symmetric encryption algorithms."""

    AES_256_GCM = "AES-256-GCM"
    XCHACHA20_POLY1305 = "XChaCha20-Poly1305"
    CHACHA20_POLY1305 = "ChaCha20-Poly1305"
    CAMELLIA_CTR_HMAC = "Camellia-CTR-HMAC"
    CAMELLIA_CTR_PLUS_HMAC = "Camellia-CTR+HMAC"
    CAMELLIA_CTR = "Camellia-CTR"
    AES_256_CBC = "AES-256-CBC"


class KeyWrapAlgorithm(str, Enum):
    """Supported hybrid key-encapsulation / key-wrap algorithms."""

    X25519 = "X25519"
    KYBER1024 = "Kyber1024"
    KYBER_1024 = "Kyber-1024"


class SignatureAlgorithm(str, Enum):
    """Supported digital signature algorithms."""

    ED25519 = "Ed25519"
    DILITHIUM3 = "Dilithium3"
    DILITHIUM5 = "Dilithium5"


class KeyDerivationFunction(str, Enum):
    """Supported password-based key derivation functions."""

    ARGON2ID = "Argon2id"
    PBKDF2 = "PBKDF2"
    SCRYPT = "Scrypt"


class CryptoAlgorithmInfo(BaseModel):
    """Metadata describing a supported cryptographic algorithm."""

    name: str
    type: str
    security_level: str
    description: str
    recommended: bool = True


class KeyPairResponse(BaseModel):
    """Client-side key pair parameter metadata."""

    public_key: str = ""
    private_key: str = ""
    algorithm: str
    key_size: int


class FileUploadRequest(BaseModel):
    """Client-supplied zero-knowledge encryption metadata on upload."""

    model_config = ConfigDict(extra="allow")

    encryption_algorithm: EncryptionAlgorithm = EncryptionAlgorithm.AES_256_GCM
    key_derivation_function: KeyDerivationFunction = KeyDerivationFunction.ARGON2ID
    salt: str = ""
    iv: str = ""
    checksum: str = ""
    auth_tag: Optional[str] = None
    use_key_wrap: bool = False
    key_wrap_algorithm: Optional[KeyWrapAlgorithm] = None
    wrapped_key: Optional[str] = None
    public_key: Optional[str] = None
    signature_algorithm: Optional[SignatureAlgorithm] = None
    signature: Optional[str] = None
    public_key_signature: Optional[str] = None
    description: Optional[str] = None
    tags: Optional[List[str]] = None


class BulkUploadRequest(BaseModel):
    """Metadata batch for bulk encrypted file upload."""

    files: List[FileUploadRequest]


class FileDecryptRequest(BaseModel):
    """Request metadata for retrieving encrypted blob for client decryption."""

    verify_integrity: bool = True


class FileDownloadRequest(BaseModel):
    """Download options for encrypted file."""

    file_id: str
    include_metadata: bool = True


class SecureDeleteRequest(BaseModel):
    """Confirmation payload for permanent encrypted file deletion."""

    confirm: bool = True
    secure_wipe: bool = True


class EncryptedFileMetadata(BaseModel):
    """Zero-knowledge encrypted file metadata persisted in MongoDB."""

    model_config = ConfigDict(extra="allow")

    file_id: str
    original_name: str
    encrypted_name: str
    file_size: int
    file_hash: str = ""
    encryption_algorithm: EncryptionAlgorithm = EncryptionAlgorithm.AES_256_GCM
    key_derivation_function: KeyDerivationFunction = KeyDerivationFunction.ARGON2ID
    nonce: str = ""
    tag: str = ""
    use_key_wrap: bool = False
    key_wrap_algorithm: Optional[KeyWrapAlgorithm] = None
    salt: str = ""
    wrapped_key: Optional[str] = None
    public_key: Optional[str] = None
    signature_algorithm: Optional[SignatureAlgorithm] = None
    signature: Optional[str] = None
    public_key_signature: Optional[str] = None
    user_id: str
    description: Optional[str] = None
    tags: List[str] = Field(default_factory=list)
    uploaded_at: datetime = Field(default_factory=_utc_now)
    created_at: datetime = Field(default_factory=_utc_now)
    last_accessed: Optional[datetime] = None
    access_count: int = 0


class FileOperationResult(BaseModel):
    """Standardized response for upload, update, and delete operations."""

    success: bool
    message: str
    file_id: Optional[str] = None
    details: Optional[Dict[str, Any]] = None
    data: Optional[Any] = None


class FileListResponse(BaseModel):
    """Paginated list of encrypted files."""

    files: List[Dict[str, Any]] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    per_page: int = 20


class EncryptionStats(BaseModel):
    """Aggregated per-user encrypted file statistics."""

    total_files: int = 0
    total_size: int = 0
    by_algorithm: Dict[str, int] = Field(default_factory=dict)
    by_wrap_type: Dict[str, int] = Field(default_factory=dict)
    recent_files: List[Dict[str, Any]] = Field(default_factory=list)

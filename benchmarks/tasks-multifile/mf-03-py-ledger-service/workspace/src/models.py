from dataclasses import dataclass
@dataclass(frozen=True)
class Entry:
    account_id: str
    side: str  # 'debit' or 'credit'
    amount: float

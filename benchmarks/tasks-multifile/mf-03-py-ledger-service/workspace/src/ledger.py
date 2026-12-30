class Ledger:
    def __init__(self):
        self.accounts = {}
        self.transactions = []
    def create_account(self, account_id, kind):
        self.accounts[account_id] = kind

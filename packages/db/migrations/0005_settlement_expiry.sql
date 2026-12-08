-- Settlement recovery: the facilitator now records the transaction hash (computed from the signed transaction)
-- and the transaction's expiry before it broadcasts. A transaction the chain has no record of after its expiry can
-- never be included, so reconciliation can release it as failed; until then its outcome stays unknown.
alter table facilitator_settlements add column if not exists tx_expiry timestamptz;

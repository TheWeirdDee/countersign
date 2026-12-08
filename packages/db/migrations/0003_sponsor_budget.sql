-- Sponsor budget and reconciliation for the x402 facilitator.
-- Each settlement reserves an estimated network fee before it is submitted (inside one transaction with the caps
-- check, so parallel settlements cannot overspend the budget). The real fee replaces the estimate once the
-- transaction is finalized. tx_hash is written as soon as the transaction is submitted, so a settlement whose
-- response was lost can be reconciled against the chain.
alter table facilitator_settlements add column if not exists fee_reserved_microccd bigint not null default 0;
alter table facilitator_settlements add column if not exists fee_microccd bigint;
alter table facilitator_settlements add column if not exists submitted_at timestamptz;
alter table facilitator_settlements add column if not exists reconciled_at timestamptz;
create index if not exists facilitator_settlements_pay_to on facilitator_settlements (pay_to, created_at desc);
create index if not exists facilitator_settlements_open on facilitator_settlements (created_at) where status = 'submitting';

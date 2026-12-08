-- Daily spend of the hosted demo agents, shared by every serverless instance (was per-process memory).
create table if not exists agent_spend (
  agent text not null,
  day date not null,
  asset text not null,
  atomic numeric(78,0) not null default 0,
  primary key (agent, day, asset)
);

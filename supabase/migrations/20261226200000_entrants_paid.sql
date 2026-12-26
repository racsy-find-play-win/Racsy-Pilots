-- New host screens: the host taps "Tap when paid" at check-in, and only paid players go in the
-- bracket. Yes/no only, never an amount. Existing rows read "not paid", which nothing uses:
-- only nights run on the new screens look at it.
alter table racsy.entrants add column if not exists paid boolean not null default false;

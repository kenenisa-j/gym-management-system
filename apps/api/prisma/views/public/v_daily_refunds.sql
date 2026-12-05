SELECT
  gym_local_date(created_at) AS DAY,
  sum(amount) AS refunded,
  count(*) AS refunds
FROM
  refunds
GROUP BY
  (gym_local_date(created_at));
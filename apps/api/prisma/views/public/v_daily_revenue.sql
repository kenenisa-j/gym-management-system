SELECT
  gym_local_date(paid_at) AS DAY,
  payment_type,
  method,
  sum(amount) AS revenue,
  count(*) AS payments
FROM
  payments
WHERE
  (STATUS = 'verified' :: payment_status)
GROUP BY
  (gym_local_date(paid_at)),
  payment_type,
  method;
WITH rev AS (
  SELECT
    (
      date_trunc(
        'month' :: text,
        (gym_local_date(payments.paid_at)) :: timestamp WITH time zone
      )
    ) :: date AS MONTH,
    sum(payments.amount) AS revenue
  FROM
    payments
  WHERE
    (payments.status = 'verified' :: payment_status)
  GROUP BY
    (
      (
        date_trunc(
          'month' :: text,
          (gym_local_date(payments.paid_at)) :: timestamp WITH time zone
        )
      ) :: date
    )
),
ref AS (
  SELECT
    (
      date_trunc(
        'month' :: text,
        (gym_local_date(refunds.created_at)) :: timestamp WITH time zone
      )
    ) :: date AS MONTH,
    sum(refunds.amount) AS refunds
  FROM
    refunds
  GROUP BY
    (
      (
        date_trunc(
          'month' :: text,
          (gym_local_date(refunds.created_at)) :: timestamp WITH time zone
        )
      ) :: date
    )
),
exp AS (
  SELECT
    (
      date_trunc(
        'month' :: text,
        (expenses.spent_on) :: timestamp WITH time zone
      )
    ) :: date AS MONTH,
    sum(expenses.amount) AS expenses
  FROM
    expenses
  WHERE
    (expenses.voided_at IS NULL)
  GROUP BY
    (
      (
        date_trunc(
          'month' :: text,
          (expenses.spent_on) :: timestamp WITH time zone
        )
      ) :: date
    )
),
months AS (
  SELECT
    rev_1.month
  FROM
    rev rev_1
  UNION
  SELECT
    ref_1.month
  FROM
    ref ref_1
  UNION
  SELECT
    exp_1.month
  FROM
    exp exp_1
)
SELECT
  m.month,
  COALESCE(rev.revenue, (0) :: numeric) AS revenue,
  COALESCE(ref.refunds, (0) :: numeric) AS refunds,
  COALESCE(exp.expenses, (0) :: numeric) AS expenses,
  (
    (
      COALESCE(rev.revenue, (0) :: numeric) - COALESCE(ref.refunds, (0) :: numeric)
    ) - COALESCE(exp.expenses, (0) :: numeric)
  ) AS net_profit
FROM
  (
    (
      (
        months m
        LEFT JOIN rev ON ((rev.month = m.month))
      )
      LEFT JOIN ref ON ((ref.month = m.month))
    )
    LEFT JOIN exp ON ((exp.month = m.month))
  );
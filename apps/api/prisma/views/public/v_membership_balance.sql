SELECT
  ms.id AS membership_id,
  ms.member_id,
  ms.price_charged,
  ms.prepaid_amount,
  c.collected,
  COALESCE(p.pending, (0) :: numeric) AS awaiting_verification,
  GREATEST((ms.price_charged - c.collected), (0) :: numeric) AS outstanding,
  GREATEST(
    (
      (ms.price_charged - c.collected) - COALESCE(p.pending, (0) :: numeric)
    ),
    (0) :: numeric
  ) AS not_yet_paid,
  GREATEST((c.collected - ms.price_charged), (0) :: numeric) AS overpaid
FROM
  (
    (
      memberships ms
      LEFT JOIN LATERAL (
        SELECT
          sum(py.amount) FILTER (
            WHERE
              (py.status = 'verified' :: payment_status)
          ) AS verified,
          sum(py.amount) FILTER (
            WHERE
              (py.status = 'pending' :: payment_status)
          ) AS pending
        FROM
          payments py
        WHERE
          (
            (py.membership_id = ms.id)
            AND (py.payment_type = 'membership' :: payment_type)
          )
      ) p ON (TRUE)
    )
    CROSS JOIN LATERAL (
      SELECT
        (
          (
            ms.prepaid_amount + COALESCE(p.verified, (0) :: numeric)
          ) - COALESCE(
            (
              SELECT
                sum(r.amount) AS sum
              FROM
                (
                  refunds r
                  JOIN payments px ON ((px.id = r.payment_id))
                )
              WHERE
                (
                  (px.membership_id = ms.id)
                  AND (px.payment_type = 'membership' :: payment_type)
                )
            ),
            (0) :: numeric
          )
        ) AS collected
    ) c
  )
WHERE
  (ms.cancelled_at IS NULL);
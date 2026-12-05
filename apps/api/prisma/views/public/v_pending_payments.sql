SELECT
  p.id,
  p.receipt_no,
  p.payment_type,
  p.method,
  p.amount,
  p.reference_no,
  p.paid_at,
  u.full_name AS member_name,
  r.full_name AS recorded_by_name
FROM
  (
    (
      (
        payments p
        LEFT JOIN members m ON ((m.id = p.member_id))
      )
      LEFT JOIN users u ON ((u.id = m.user_id))
    )
    JOIN users r ON ((r.id = p.recorded_by))
  )
WHERE
  (p.status = 'pending' :: payment_status);
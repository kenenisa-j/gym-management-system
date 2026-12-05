SELECT
  a.id,
  a.member_id,
  m.membership_code,
  u.full_name,
  a.checked_in_at,
  a.checked_out_at,
  a.check_in_method,
  a.auto_closed
FROM
  (
    (
      attendance a
      JOIN members m ON ((m.id = a.member_id))
    )
    JOIN users u ON ((u.id = m.user_id))
  )
WHERE
  (a.local_date = gym_today());
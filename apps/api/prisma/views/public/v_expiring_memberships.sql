SELECT
  ms.id AS membership_id,
  ms.member_id,
  u.full_name,
  u.phone,
  ms.end_date,
  (ms.end_date - gym_today()) AS days_left,
  CASE
    WHEN (ms.end_date < gym_today()) THEN 'expired' :: text
    ELSE (
      ((ms.end_date - gym_today())) :: text || '_days' :: text
    )
  END AS bucket
FROM
  (
    (
      memberships ms
      JOIN members m ON ((m.id = ms.member_id))
    )
    JOIN users u ON ((u.id = m.user_id))
  )
WHERE
  (
    (ms.cancelled_at IS NULL)
    AND (
      ms.end_date = (
        SELECT
          max(x.end_date) AS max
        FROM
          memberships x
        WHERE
          (
            (x.member_id = ms.member_id)
            AND (x.cancelled_at IS NULL)
          )
      )
    )
    AND (
      (
        (ms.end_date - gym_today()) = ANY (ARRAY [7, 3, 1])
      )
      OR (ms.end_date < gym_today())
    )
  );
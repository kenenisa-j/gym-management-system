SELECT
  m.id AS member_id,
  m.membership_code,
  u.full_name,
  u.phone,
  u.email,
  CASE
    WHEN (m.manual_status <> 'none' :: member_manual_status) THEN (m.manual_status) :: text
    WHEN (fr.membership_id IS NOT NULL) THEN 'frozen' :: text
    WHEN (cur.id IS NOT NULL) THEN 'active' :: text
    ELSE 'expired' :: text
  END AS STATUS,
  cur.id AS current_membership_id,
  COALESCE(cur.end_date, lastm.end_date) AS membership_end_date,
  (
    (cur.id IS NULL)
    AND (lastm.id IS NULL)
  ) AS never_had_membership
FROM
  (
    (
      (
        (
          members m
          JOIN users u ON ((u.id = m.user_id))
        )
        LEFT JOIN LATERAL (
          SELECT
            ms.id,
            ms.end_date
          FROM
            memberships ms
          WHERE
            (
              (ms.member_id = m.id)
              AND (ms.cancelled_at IS NULL)
              AND (
                (gym_today() >= ms.start_date)
                AND (
                  gym_today() <= (
                    ms.end_date + (
                      (
                        SELECT
                          gym_settings.grace_days
                        FROM
                          gym_settings
                        WHERE
                          (gym_settings.id = 1)
                      )
                    ) :: integer
                  )
                )
              )
            )
          ORDER BY
            ms.end_date DESC
          LIMIT
            1
        ) cur ON (TRUE)
      )
      LEFT JOIN LATERAL (
        SELECT
          ms.id,
          ms.end_date
        FROM
          memberships ms
        WHERE
          (
            (ms.member_id = m.id)
            AND (ms.cancelled_at IS NULL)
          )
        ORDER BY
          ms.end_date DESC
        LIMIT
          1
      ) lastm ON (TRUE)
    )
    LEFT JOIN LATERAL (
      SELECT
        f.membership_id
      FROM
        (
          membership_freezes f
          JOIN memberships ms ON ((ms.id = f.membership_id))
        )
      WHERE
        (
          (ms.member_id = m.id)
          AND (ms.cancelled_at IS NULL)
          AND (
            (gym_today() >= f.freeze_start)
            AND (
              gym_today() <= COALESCE(f.freeze_end, 'infinity' :: date)
            )
          )
        )
      LIMIT
        1
    ) fr ON (TRUE)
  );
SELECT
  x.inside_now,
  s.capacity,
  CASE
    WHEN (s.capacity IS NULL) THEN NULL :: numeric
    ELSE round(
      (
        (100.0 * (x.inside_now) :: numeric) / (s.capacity) :: numeric
      ),
      1
    )
  END AS pct_full,
  CASE
    WHEN (s.capacity IS NULL) THEN 'unknown' :: text
    WHEN (
      (
        (100.0 * (x.inside_now) :: numeric) / (s.capacity) :: numeric
      ) < (s.busy_quiet_below_pct) :: numeric
    ) THEN 'quiet' :: text
    WHEN (
      (
        (100.0 * (x.inside_now) :: numeric) / (s.capacity) :: numeric
      ) > (s.busy_busy_above_pct) :: numeric
    ) THEN 'busy' :: text
    ELSE 'moderate' :: text
  END AS LEVEL
FROM
  (
    gym_settings s
    CROSS JOIN LATERAL (
      SELECT
        (count(*)) :: integer AS inside_now
      FROM
        attendance
      WHERE
        (
          (attendance.local_date = gym_today())
          AND (attendance.checked_out_at IS NULL)
          AND (
            ((NOW() AT TIME ZONE 'Africa/Addis_Ababa' :: text)) :: time without time zone <= s.closing_time
          )
        )
    ) x
  )
WHERE
  (s.id = 1);
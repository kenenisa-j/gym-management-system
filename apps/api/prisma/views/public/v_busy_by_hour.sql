SELECT
  (
    EXTRACT(
      isodow
      FROM
        (
          checked_in_at AT TIME ZONE 'Africa/Addis_Ababa' :: text
        )
    )
  ) :: integer AS weekday,
  (
    EXTRACT(
      HOUR
      FROM
        (
          checked_in_at AT TIME ZONE 'Africa/Addis_Ababa' :: text
        )
    )
  ) :: integer AS HOUR,
  round(((count(*)) :: numeric / 8.0), 1) AS avg_checkins
FROM
  attendance
WHERE
  (local_date >= (gym_today() - 56))
GROUP BY
  (
    (
      EXTRACT(
        isodow
        FROM
          (
            checked_in_at AT TIME ZONE 'Africa/Addis_Ababa' :: text
          )
      )
    ) :: integer
  ),
  (
    (
      EXTRACT(
        HOUR
        FROM
          (
            checked_in_at AT TIME ZONE 'Africa/Addis_Ababa' :: text
          )
      )
    ) :: integer
  );
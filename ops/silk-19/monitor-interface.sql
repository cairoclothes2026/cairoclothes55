-- Anonymous operations only. Cache hits for grid revalidation save the reported bytes.
SELECT blob1 AS operation, blob2 AS state, double2 AS response_status,
       SUM(_sample_interval) AS events,
       quantileExactWeighted(0.95)(double1, _sample_interval) AS p95_ms,
       SUM(double3 * _sample_interval) AS bytes_processed_or_saved
FROM cc_performance_v1
WHERE timestamp >= NOW() - INTERVAL '24' HOUR
  AND blob1 IN ('page','catalog','grid','product-write','photos','producer','queue','notification','api-failure','photo-alerts')
GROUP BY operation, state, response_status
ORDER BY operation, state, response_status;

-- Compare timings in milliseconds and layout stability as a unitless score.
SELECT blob1 AS metric, blob2 AS screen, SUM(_sample_interval) AS samples,
       quantileExactWeighted(0.75)(double1, _sample_interval) AS p75_value
FROM cc_performance_v1
WHERE timestamp >= NOW() - INTERVAL '24' HOUR AND blob1 IN ('LCP','INP','CLS')
GROUP BY metric, screen
ORDER BY metric, screen

-- Run using Cloudflare Workers Analytics Engine SQL.
SELECT blob1 AS kind, blob2 AS state, SUM(_sample_interval) AS events,
       quantileExactWeighted(0.95)(double1, _sample_interval) AS p95_ms,
       SUM(double3 * _sample_interval) AS validated_bytes
FROM cc_performance_v1
WHERE timestamp >= NOW() - INTERVAL '24' HOUR
GROUP BY kind, state
ORDER BY kind, state

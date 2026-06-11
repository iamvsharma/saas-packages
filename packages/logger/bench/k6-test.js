import http from "k6/http";
import { check } from "k6";

export const options = {
  scenarios: {
    surge: {
      executor: "ramping-arrival-rate",
      preAllocatedVUs: 100000,
      maxVUs: 100000,
      stages: [
        { duration: "10s", target: 10000 },
        { duration: "30s", target: 100000 },
        { duration: "30s", target: 100000 },
      ],
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<500"],
    http_req_failed: ["rate<0.01"],
  },
};

export default function () {
  const res = http.get("http://localhost:3000/", {
    headers: { "x-user-id": `user-${__VU}` },
  });
  check(res, { "status 200": (r) => r.status === 200 });
}

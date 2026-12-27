import { useEffect, useState } from "react";

const minuteNow = () => Math.floor(Date.now() / 60000);

export function useMinute() {
  const [minute, setMinute] = useState(minuteNow);
  useEffect(() => {
    const timer = setInterval(() => setMinute(minuteNow()), 5000);
    return () => clearInterval(timer);
  }, []);
  return minute;
}

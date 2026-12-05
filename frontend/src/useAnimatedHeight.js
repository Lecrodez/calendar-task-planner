import { useLayoutEffect, useRef } from 'react';

export function useAnimatedHeight() {
  const frame = useRef(null);
  const content = useRef(null);

  useLayoutEffect(() => {
    const wrapper = frame.current;
    const body = content.current;
    const measure = () => {
      wrapper.style.height = body.getBoundingClientRect().height + 'px';
    };
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(body);
    return () => observer.disconnect();
  }, []);

  return { frame, content };
}

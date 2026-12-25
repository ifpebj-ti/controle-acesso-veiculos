/**
 * The campus gatehouse with a barrier in front of the vehicle gate. The drawing
 * uses the pixels of the photo as its scale, so both are cropped together.
 */
export function GatehousePhoto() {
  return (
    <>
      <img
        alt=""
        className="login-visual-photo"
        src="/brand/campus-gatehouse.jpg"
      />
      <svg
        aria-hidden="true"
        className="login-visual-photo"
        focusable="false"
        preserveAspectRatio="xMidYMax slice"
        viewBox="0 0 1102 1601"
      >
        <defs>
          <linearGradient id="gate-post" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#f0eee6" />
            <stop offset="0.62" stopColor="#dcdad1" />
            <stop offset="0.66" stopColor="#a5a69f" />
            <stop offset="1" stopColor="#8c8e88" />
          </linearGradient>
          <linearGradient id="gate-arm-light" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.25" />
            <stop offset="0.5" stopColor="#000000" stopOpacity="0" />
            <stop offset="1" stopColor="#000000" stopOpacity="0.38" />
          </linearGradient>
          <pattern
            height="11"
            id="gate-arm-tape"
            patternUnits="userSpaceOnUse"
            width="84"
          >
            <rect fill="#ebe8df" height="11" width="84" />
            <rect fill="#ab2f29" height="11" width="42" />
          </pattern>
          <filter height="3" id="gate-shadow" width="1.6" x="-0.3" y="-1">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>
        <path
          d="M806 1302h52l-46 17h-66Z"
          fill="#14171c"
          filter="url(#gate-shadow)"
          opacity="0.6"
        />
        <g className="gate-arm">
          <rect
            fill="url(#gate-arm-tape)"
            height="11"
            rx="2"
            width="345"
            x="800"
            y="1190"
          />
          <rect
            fill="url(#gate-arm-light)"
            height="11"
            rx="2"
            width="345"
            x="800"
            y="1190"
          />
        </g>
        <path
          d="M808 1182q0-5 5-5h36q5 0 5 5v121h-46Z"
          fill="url(#gate-post)"
        />
        <path d="M808 1290h46v14h-46Z" fill="#3c3f3e" />
        <path d="M806 1176h50v5h-50Z" fill="#5c605d" />
      </svg>
    </>
  );
}

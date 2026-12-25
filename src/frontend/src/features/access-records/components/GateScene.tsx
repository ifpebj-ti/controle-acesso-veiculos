import { Icon } from "../../../components/ui/Icon";
import { getVehiclePresentation } from "../model/vehicleTypePresentation";

/** The arm goes up and the vehicle passes. It only illustrates the notice. */
export function GateScene({ vehicleType }: { vehicleType?: string | null }) {
  return (
    <svg
      aria-hidden="true"
      className="gate-scene"
      data-testid="gate-scene"
      focusable="false"
      viewBox="0 -14 200 78"
    >
      <path className="gate-scene__road" d="M0 56H200" />
      <g className="gate-scene__vehicle">
        <Icon
          height={52}
          name={getVehiclePresentation(vehicleType).icon}
          width={52}
          x={140}
          y={8}
        />
      </g>
      <path className="gate-scene__post" d="M122 56V30M115 56h14" />
      <g className="gate-scene__arm">
        <path className="gate-scene__beam" d="M122 30H78" />
        <path className="gate-scene__stripes" d="M110 30H78" />
      </g>
      <circle className="gate-scene__pivot" cx="122" cy="30" r="4.5" />
    </svg>
  );
}

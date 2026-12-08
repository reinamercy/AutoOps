import nextVitals from "eslint-config-next/core-web-vitals";

export default [
  ...nextVitals,
  {
    files: [
      "components/nexus/Topology.tsx",
      "components/nexus/investigation.tsx",
      "components/nexus/records.tsx",
    ],
    // These existing views reset local selection and playback when external context changes.
    rules: { "react-hooks/set-state-in-effect": "off" },
  },
];

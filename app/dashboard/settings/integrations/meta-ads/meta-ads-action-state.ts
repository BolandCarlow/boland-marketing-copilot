export type MetaConnectionActionState = {
  status: "idle" | "success" | "error";
  message: string;
};

export const initialMetaConnectionActionState: MetaConnectionActionState = {
  status: "idle",
  message: "",
};

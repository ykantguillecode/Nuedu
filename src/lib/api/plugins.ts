import { invoke } from "@tauri-apps/api/core";

export type Plugin = {
  id: string; nombre: string; version: string; api: number; entrada: string; permisos: string[]; activo: boolean;
};

export const plugins = {
  pluginsList: () => invoke<Plugin[]>("plugins_list"),
  pluginInstall: (src: string) => invoke<Plugin>("plugin_install", { src }),
  pluginRemove: (id: string) => invoke<void>("plugin_remove", { id }),
  pluginSet: (id: string, activo: boolean, permisos: string[]) => invoke<void>("plugin_set", { id, activo, permisos }),
  pluginDataGet: (id: string) => invoke<string | null>("plugin_data_get", { id }),
  pluginDataSet: (id: string, data: string) => invoke<void>("plugin_data_set", { id, data }),
};

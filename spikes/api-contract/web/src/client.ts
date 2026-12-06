import createClient from "openapi-fetch";
import type { paths } from "./schema";

const client = createClient<paths>({ baseUrl: "http://127.0.0.1:8080" });

export async function songTitle(id: string): Promise<string> {
  const { data, error } = await client.GET("/api/v1/songs/{id}", { params: { path: { id } } });
  if (error) throw new Error(error.detail);
  return data.title;
}

export async function createSong(title: string): Promise<string> {
  const { data, error } = await client.POST("/api/v1/songs", { body: { title } });
  if (error) throw new Error(error.detail);
  return data.id;
}

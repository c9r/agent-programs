/// <reference types="astro/client" />

declare namespace App {
  /** What the daemon hands the UI's server with every request. */
  interface Locals {
    program: import("@ap/shared").ProgramReader;
    access: import("@ap/shared").OwnerAccess;
  }
}

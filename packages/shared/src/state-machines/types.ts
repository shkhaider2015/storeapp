import { type ActorType } from '../enums/actor-type';

export interface Transition<S extends string = string> {
  from: S;
  to: S;
  /** Names why the transition happens; unique per `from` within a machine. */
  event: string;
  /** Actor types allowed to trigger it. Permissions and guards are checked in services. */
  actors: readonly ActorType[];
}

export interface StateMachineDefinition<S extends string = string> {
  name: string;
  /** Every status the machine knows. */
  statuses: readonly S[];
  /** Statuses a new record may start in. */
  initial: readonly S[];
  /** Statuses with no way out. */
  terminal: readonly S[];
  transitions: readonly Transition<S>[];
}

/** Builds a definition and keeps literal status types. */
export function defineStateMachine<S extends string>(
  definition: StateMachineDefinition<S>,
): StateMachineDefinition<S> {
  return definition;
}

export function findTransition<S extends string>(
  machine: StateMachineDefinition<S>,
  from: S,
  event: string,
): Transition<S> | undefined {
  return machine.transitions.find((t) => t.from === from && t.event === event);
}

/** Transitions available from a status, optionally only those an actor may trigger. */
export function availableTransitions<S extends string>(
  machine: StateMachineDefinition<S>,
  from: S,
  actor?: ActorType,
): Transition<S>[] {
  return machine.transitions.filter(
    (t) => t.from === from && (actor === undefined || t.actors.includes(actor)),
  );
}

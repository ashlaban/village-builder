// @sys sim/standing [material]: what a pawn is bound for, read only: the questions the fields sim/agents writes answer
import type { State, Agent } from '../types.ts';
// sim/agents writes a pawn's standing (agent.homeward, journey, idleUntil, calledTo) and loads after several of the modules that need to
// know it, so the questions live here, ahead of them all, and import nothing. A reader asks one of these and does not read the field;
// what each answer means is said once, here. sim/pose's travelling, unbound and atWork are of the same family and stay where their
// importers find them.
// @asks agent.homeward, agent.journey, agent.idleUntil, agent.calledTo: the read side of sim/agents, which loads after its readers

// Walking home to its bed (sim/agents goHome), until it is in or bound elsewhere.
const goingHome = (a: Agent) => !!a.homeward;
// On a journey at all: walking one of its legs, or resting on the road before the first or between two.
const onJourney = (a: Agent) => !!a.journey;
// Resting on the road between a journey's legs (it keeps its route).
const restingOnRoad = (a: Agent) => a.journey === 'rest';
// Its wait (a pastime, a talk, a rest) still runs: nothing new is offered it before the wait ends.
const waiting = (st: State, a: Agent) => a.idleUntil > st.t;
// Its wait runs to game time `until` or past it (a talk may lengthen a wait, never shorten it): the wait is still the one set to end
// then, not a shorter one set since (a rest abed after an illness).
const waitsTill = (a: Agent, until: number) => a.idleUntil >= until - 1e-9;
// The head's call it is answering (the task's key and the hour it was called), or undefined.
const callOf = (a: Agent) => a.calledTo;
export { goingHome, onJourney, restingOnRoad, waiting, waitsTill, callOf };

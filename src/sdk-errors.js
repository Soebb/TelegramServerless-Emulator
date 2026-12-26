// An expected, user-visible failure from a Mini App endpoint.
export class EndpointError extends Error {
  constructor(description, parameters = {}) {
    super(description);
    this.name = 'EndpointError';
    this.type = 'ENDPOINT_ERROR';
    this.description = description;
    this.parameters = parameters;
  }
}

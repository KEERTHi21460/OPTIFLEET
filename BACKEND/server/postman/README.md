# Using the local Optifleet API in Postman

Import `Optifleet Local.postman_collection.json` into Postman. It targets
`http://localhost:5000`, the API URL configured for the local web app.

Before sending a request, set the collection variables:

- `clientId`: the `client_id` (or `id` if no `client_id` exists) from the
  account currently signed in to the web app.
- `role`: that account's role, such as `user`, `admin`, or `superadmin`
  (role matching is case-insensitive).
- `vehicleId`: the database ID of the vehicle to retrieve, update, or delete.
  A successful `Create vehicle` request saves its returned ID automatically.

The vehicle endpoints require the `x-client-id` and `x-role` headers. Use the
same identity values as the web app so both clients see the same tenant's
vehicles. Organization users can see vehicles assigned to themselves,
unassigned vehicles in their organization, and vehicles assigned to an admin
in their organization. If an admin assigns a vehicle to a different regular
user by setting `"clientId": <that user's client_id>`, it remains scoped to
that user.

Create and update request bodies use the same camelCase fields as the web app;
replace the `REPLACE_ME` values and use a valid 17-character chassis number
before sending. Updates currently require the complete set of required vehicle
fields, not only the field being changed.

Both clients read and write through the same API and database. A successful
vehicle create, update, delete, or import from Postman notifies the open web
app to fetch the latest list automatically; the web app also refreshes the
vehicle list every five seconds as a fallback. Postman does not update an
earlier response automatically; send `Get vehicles` again to fetch current
data.

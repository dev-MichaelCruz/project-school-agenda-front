# Agent Instructions for `src/app/services/classrooms/`

## Service Overview

This directory contains services for managing classrooms in the school agenda application.

## File: `classrooms.service.ts`

### Purpose
The `ClassroomsService` handles CRUD operations for classrooms, providing methods to fetch, create, update, and delete classroom resources. It integrates with the backend API using Angular's `HttpClient`.

### Service Structure
- **Dependency Injection**: Uses Angular's DI system with `inject()` for dependency management
- **HTTP Client**: Leverages `HttpClient` for making HTTP requests
- **Error Handling**: Includes comprehensive error handling using RxJS operators

### API Endpoints
The service interacts with the following backend endpoints:
- `GET /classrooms` - Retrieve all classrooms
- `GET /classrooms/:id` - Retrieve a specific classroom
- `POST /classrooms` - Create a new classroom
- `PUT /classrooms/:id` - Update an existing classroom
- `DELETE /classrooms/:id` - Delete a classroom

### Code Conventions
1. **Imports**: Import dependencies at the top of the file, grouped by type:
   - Angular core modules
   - RxJS operators
   - Models/interfaces
   - Other services

2. **Method Naming**:
   - Use descriptive verb-based names for CRUD operations
   - Follow the pattern: `getClassName()`, `createClassName()`, `updateClassName()`, `deleteClassName()`

3. **Return Types**:
   - Always specify return types explicitly using `Observable<T>`
   - Use proper TypeScript interfaces for request/response types

4. **Error Handling**:
   - Use RxJS `catchError` operator for handling HTTP errors
   - Log errors appropriately
   - Provide user-friendly error messages when possible

5. **RxJS Patterns**:
   - Use `pipe()` for chaining operators
   - Handle subscription management in consuming components
   - Consider using `shareReplay()` for caching if appropriate

### Testing Requirements
- Create unit tests using Jasmine/Karma
- Mock the `HttpClient` using `HttpClientTestingModule`
- Test success and error scenarios for each method
- Verify correct HTTP methods and endpoints are used

### Best Practices
- Keep service methods focused on a single responsibility
- Use immutable data patterns where possible
- Consider using `BehaviorSubject` or `Subject` for state management if needed
- Implement proper TypeScript typing for all request/response objects
- Document complex logic with inline comments when necessary

### Integration Points
- This service is typically consumed by classroom-related components
- May integrate with authentication services for authorization
- Should handle loading states in consuming components

### Future Considerations
- Consider implementing caching strategies for frequently accessed data
- Add pagination support if the classroom list grows large
- Implement optimistic updates for better UX
- Consider adding retry logic for network failures

---

**Note**: Keep this file updated as the service evolves. Add new sections as requirements change.
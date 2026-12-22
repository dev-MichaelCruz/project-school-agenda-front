# Agent Instructions for Project School Agenda Front

## Project Overview

This is an Angular frontend application for a school agenda management system. The project follows modern Angular best practices and uses TypeScript throughout.

## Project Structure

```
src/
├── app/
│   ├── services/          # Business logic and API integration
│   ├── components/        # Reusable UI components
│   ├── pages/            # Route-level components
│   ├── models/           # TypeScript interfaces and types
│   ├── guards/           # Route guards
│   ├── interceptors/      # HTTP interceptors
│   └── ...
├── assets/               # Static assets
└── environments/          # Environment configuration
```

## Service Architecture

### Service Design Principles

1. **Single Responsibility**: Each service should handle one domain/entity
2. **Dependency Injection**: Use Angular's DI system with `inject()` function
3. **Observable Patterns**: Return Observables from services, never Promises
4. **Error Handling**: Use RxJS `catchError` operator for error management
5. **Type Safety**: All methods must have explicit return types

### Service File Structure

```typescript
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { catchError } from 'rxjs/operators';

@Injectable({
  providedIn: 'root'
})
export class ExampleService {
  private http = inject(HttpClient);
  private baseUrl = 'https://api.example.com';

  getResource(id: string): Observable<Resource> {
    return this.http.get<Resource>(`${this.baseUrl}/resources/${id}`)
      .pipe(catchError(this.handleError));
  }

  private handleError(error: any): Observable<never> {
    console.error('Error occurred:', error);
    throw error;
  }
}
```

### Naming Conventions

- **Services**: Use `*.service.ts` suffix (e.g., `classrooms.service.ts`)
- **Services location**: Place in `src/app/services/{feature}/` directory
- **Class names**: PascalCase with `Service` suffix (e.g., `ClassroomsService`)
- **Methods**: Use descriptive verbs (get, create, update, delete, find)

### HTTP Operations Pattern

```typescript
// GET - List all
getAll(): Observable<Resource[]> {
  return this.http.get<Resource[]>(`${this.baseUrl}/resources`);
}

// GET - By ID
getById(id: string): Observable<Resource> {
  return this.http.get<Resource>(`${this.baseUrl}/resources/${id}`);
}

// POST - Create
create(resource: CreateResourceDto): Observable<Resource> {
  return this.http.post<Resource>(`${this.baseUrl}/resources`, resource);
}

// PUT - Update
update(id: string, resource: UpdateResourceDto): Observable<Resource> {
  return this.http.put<Resource>(`${this.baseUrl}/resources/${id}`, resource);
}

// DELETE - Remove
delete(id: string): Observable<void> {
  return this.http.delete<void>(`${this.baseUrl}/resources/${id}`);
}
```

## Component Architecture

### Component Design Principles

1. **Smart vs Dumb**: Separate container components (smart) from presentational components (dumb)
2. **Input/Output**: Use `@Input()` and `@Output()` for component communication
3. **Standalone Components**: Prefer standalone components over NgModules
4. **Signals**: Use Angular signals for reactive state when appropriate
5. **Change Detection**: Use `ChangeDetectionStrategy.OnPush` for performance

### Component Structure

```typescript
import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';

@Component({
  selector: 'app-example',
  standalone: true,
  imports: [/* dependencies */],
  templateUrl: './example.component.html',
  styleUrls: ['./example.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ExampleComponent {
  @Input() data: ExampleData | null = null;
  @Output() dataChange = new EventEmitter<ExampleData>();

  // Component logic
}
```

## State Management

### Using Services for State

```typescript
@Injectable({ providedIn: 'root' })
export class ExampleService {
  private subject = new BehaviorSubject<ExampleData[]>([]);
  readonly data$ = this.subject.asObservable();

  setData(data: ExampleData[]): void {
    this.subject.next(data);
  }
}
```

### Using Signals (Angular 16+)

```typescript
@Component({...})
export class ExampleComponent {
  private dataSignal = signal<ExampleData[]>([]);
  readonly data = this.dataSignal.asReadonly();

  updateData(data: ExampleData[]): void {
    this.dataSignal.set(data);
  }
}
```

## Error Handling

### Global Error Handling

Create an error interceptor to handle errors globally:

```typescript
@Injectable()
export class ErrorInterceptor implements HttpInterceptor {
  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    return next.handle(req).pipe(
      catchError(error => {
        console.error('HTTP Error:', error);
        // Handle error globally (show notification, redirect, etc.)
        return throwError(() => error);
      })
    );
  }
}
```

### Component-Level Error Handling

```typescript
loadData(): void {
  this.service.getData().pipe(
    catchError(error => {
      this.errorMessage = 'Failed to load data';
      console.error(error);
      return of([]); // Return fallback data
    })
  ).subscribe(data => {
    this.data = data;
  });
}
```

## Testing

### Unit Testing Services

```typescript
describe('ExampleService', () => {
  let service: ExampleService;
  let httpMock: HttpClientTestingModule;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [ExampleService]
    });

    service = TestBed.inject(ExampleService);
    httpMock = TestBed.inject(HttpClientTestingModule);
  });

  it('should fetch data', () => {
    // Test implementation
  });
});
```

### Unit Testing Components

```typescript
describe('ExampleComponent', () => {
  let component: ExampleComponent;
  let fixture: ComponentFixture<ExampleComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExampleComponent]
    }).compileComponents();

    fixture = TestBed.createComponent(ExampleComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
```

## Routing

### Route Configuration

```typescript
export const routes: Routes = [
  {
    path: 'example',
    loadComponent: () => import('./pages/example.component').then(m => m.ExampleComponent),
    canActivate: [AuthGuard],
    data: { title: 'Example Page' }
  }
];
```

### Lazy Loading

Use lazy loading for feature modules/components to improve performance:

```typescript
const { path } = route;
if (path === 'example') {
  return import('./pages/example.component').then(m => m.ExampleComponent);
}
```

## Styling

### CSS Guidelines

1. Use CSS custom properties for theming
2. Follow BEM methodology for class naming
3. Use Angular's view encapsulation (default: Emulated)
4. Prefer scoped styles over global styles
5. Use `::ng-deep` sparingly and only when necessary

### Responsive Design

```css
/* Mobile first approach */
.component {
  padding: 1rem;
}

@media (min-width: 768px) {
  .component {
    padding: 2rem;
  }
}
```

## Performance Optimization

### Change Detection

- Use `ChangeDetectionStrategy.OnPush` for components
- Use `trackBy` functions in `*ngFor` / `@for` loops
- Consider using `async` pipe in templates

### Memory Management

- Unsubscribe from Observables in `ngOnDestroy`
- Use `takeUntil` or `DestroyRef` for automatic cleanup
- Clear timers and intervals in cleanup

```typescript
export class ExampleComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();

  ngOnInit() {
    this.service.getData()
      .pipe(takeUntil(this.destroy$))
      .subscribe(data => this.data = data);
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
```

## Security

### Authentication

- Use HTTP interceptors to attach auth tokens
- Implement route guards for protected routes
- Store tokens securely (consider httpOnly cookies)

### Authorization

- Use role-based access control
- Implement guards for route protection
- Hide UI elements based on user permissions

## Code Quality

### Linting

- Follow the project's ESLint configuration
- Use TypeScript strict mode
- Run `npm run lint` before committing

### Formatting

- Use Prettier for code formatting
- Configure editor to format on save
- Maintain consistent indentation (2 spaces)

### Documentation

- Use JSDoc comments for public APIs
- Document complex logic with inline comments
- Keep README files updated

## Git Workflow

### Commit Messages

Follow conventional commits:
- `feat:` New feature
- `fix:` Bug fix
- `docs:` Documentation changes
- `style:` Code style changes
- `refactor:` Code refactoring
- `test:` Test additions or changes
- `chore:` Maintenance tasks

### Branch Naming

- `feature/` - New features
- `bugfix/` - Bug fixes
- `hotfix/` - Urgent fixes
- `release/` - Release preparation

## Environment Configuration

### Environment Files

- `environment.ts` - Development settings
- `environment.prod.ts` - Production settings

### Environment Usage

```typescript
import { environment } from '../../environments/environment';

const apiUrl = environment.apiUrl;
```

## Dependencies

### Adding New Dependencies

1. Use `npm install` to add packages
2. Update `package.json` with the dependency
3. Import in the appropriate module/component
4. Update this documentation if needed

### Removing Dependencies

1. Use `npm uninstall` to remove packages
2. Remove all imports and references
3. Update this documentation if needed

---

## Quick Reference

### Useful Commands

```bash
npm start              # Start development server
npm run build          # Build for production
npm run test           # Run unit tests
npm run lint           # Run linter
npm run e2e            # Run end-to-end tests
```

### Common Patterns

- **HTTP Client**: Always use `inject(HttpClient)` for dependency injection
- **Observables**: Return Observables from services, use `pipe()` for operators
- **Signals**: Use for simple reactive state management
- **Guards**: Implement for route protection
- **Interceptors**: Use for cross-cutting concerns (auth, logging, error handling)

---

**Note**: This file should be updated as the project evolves. Keep it current with the latest architectural decisions and best practices.
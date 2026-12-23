use std::time::SystemTime;

use application::error::{AppError, PortFuture};
use application::idempotency::IdempotencyKey;
use application::library::person::PersonRepository;
use domain::audit::AuditEvent;
use domain::library::{
    CatalogNumber, Credit, CreditRole, CreditTarget, CreditedVersion, Language, Person, PersonCredit, PersonCreditKey,
    PersonName, Revision, VersionKind, WorkTitle,
};
use domain::shared::{MemberId, MusicWorkId, PersonId, VersionId};
use sqlx::{PgConnection, PgExecutor, PgPool};
use time::OffsetDateTime;
use uuid::Uuid;

use super::IDEMPOTENCY_KEY_LIFETIME;
use crate::audit;
use crate::postgres::{port, to_app_error};

pub struct PgPersonRepository {
    pool: PgPool,
}

struct Row {
    id: Uuid,
    name: String,
    revision: i32,
}

struct CreditRow {
    role: String,
    id: Uuid,
    name: String,
    revision: i32,
}

struct PersonCreditRow {
    role: String,
    music_work_id: Uuid,
    title: String,
    version_id: Option<Uuid>,
    catalog_number: Option<i32>,
    kind: Option<String>,
    language: Option<String>,
}

impl PgPersonRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn suggest(&self, text: &PersonName, count: usize) -> Result<Vec<Person>, AppError> {
        // shortcut: a name matches inside a word, so this reads every person; add a trigram index at 100,000 people.
        let rows = sqlx::query_as!(
            Row,
            "SELECT id, name, revision FROM person
             WHERE strpos(lower(name), lower($1)) > 0
             ORDER BY lower(name) <> lower($1), strpos(lower(name), lower($1)) <> 1, name, id
             LIMIT $2",
            text.as_str(),
            limit(count)?,
        )
        .fetch_all(&self.pool)
        .await;
        port(rows)?.iter().map(person).collect()
    }

    async fn insert(
        &self,
        name: &PersonName,
        key: Option<&IdempotencyKey>,
        event: AuditEvent,
    ) -> Result<Person, AppError> {
        let member = event.member.map(MemberId::as_uuid);
        let since = event.occurred_at.checked_sub(IDEMPOTENCY_KEY_LIFETIME);
        let since = OffsetDateTime::from(since.unwrap_or(SystemTime::UNIX_EPOCH));
        if let Some(existing) = self.created_with(member, key, since).await? {
            return Ok(existing);
        }
        let mut transaction = port(self.pool.begin().await)?;
        let row = sqlx::query_as!(
            Row,
            "INSERT INTO person (name) VALUES ($1) RETURNING id, name, revision",
            name.as_str(),
        )
        .fetch_one(&mut *transaction)
        .await;
        let created = person(&port(row)?)?;
        port(audit::insert(&mut *transaction, event, Some(created.id.as_uuid())).await)?;
        let Some(key) = key else {
            port(transaction.commit().await)?;
            return Ok(created);
        };
        let claimed = sqlx::query!(
            "INSERT INTO person_idempotency_key (member_id, key, person_id, created_at) VALUES ($1, $2, $3, $4)
             ON CONFLICT (member_id, key) DO UPDATE
                 SET person_id = EXCLUDED.person_id, created_at = EXCLUDED.created_at
                 WHERE person_idempotency_key.created_at <= $5",
            member,
            key.as_str(),
            created.id.as_uuid(),
            OffsetDateTime::from(event.occurred_at),
            since,
        )
        .execute(&mut *transaction)
        .await;
        if port(claimed)?.rows_affected() == 1 {
            port(transaction.commit().await)?;
            return Ok(created);
        }
        // A request with the same key committed while this one waited, so this one changes nothing.
        port(transaction.rollback().await)?;
        self.created_with(member, Some(key), since)
            .await?
            .ok_or_else(|| AppError::Unexpected("the idempotency key vanished".to_owned()))
    }

    async fn created_with(
        &self,
        member: Option<Uuid>,
        key: Option<&IdempotencyKey>,
        since: OffsetDateTime,
    ) -> Result<Option<Person>, AppError> {
        let Some(key) = key else { return Ok(None) };
        let row = sqlx::query_as!(
            Row,
            "SELECT p.id, p.name, p.revision
             FROM person p JOIN person_idempotency_key k ON k.person_id = p.id
             WHERE k.member_id = $1 AND k.key = $2 AND k.created_at > $3",
            member,
            key.as_str(),
            since,
        )
        .fetch_optional(&self.pool)
        .await;
        port(row)?.as_ref().map(person).transpose()
    }

    async fn save(
        &self,
        id: PersonId,
        revision: Revision,
        name: &PersonName,
        event: AuditEvent,
    ) -> Result<Person, AppError> {
        let revision = i32::try_from(revision.0).map_err(|_| AppError::PreconditionFailed)?;
        let mut transaction = port(self.pool.begin().await)?;
        let updated = sqlx::query!(
            "UPDATE person SET name = $3, revision = revision + 1 WHERE id = $1 AND revision = $2",
            id.as_uuid(),
            revision,
            name.as_str(),
        )
        .execute(&mut *transaction)
        .await;
        let updated = port(updated)?.rows_affected() == 1;
        // Fails with `AppError::NotFound` when the person does not exist, whatever the revision.
        let person = one(&mut *transaction, id).await?;
        if !updated {
            return Err(AppError::PreconditionFailed);
        }
        port(audit::insert(&mut *transaction, event, Some(id.as_uuid())).await)?;
        port(transaction.commit().await)?;
        Ok(person)
    }

    async fn credits(&self, target: CreditTarget) -> Result<Vec<Credit>, AppError> {
        let mut connection = port(self.pool.acquire().await)?;
        let (work, version) = columns(target);
        let rows = sqlx::query_as!(
            CreditRow,
            "SELECT c.role, p.id, p.name, p.revision
             FROM credit c JOIN person p ON p.id = c.person_id
             WHERE c.music_work_id = $1 OR c.version_id = $2
             ORDER BY array_position($3::text[], c.role), p.name, p.id",
            work,
            version,
            &role_order(),
        )
        .fetch_all(&mut *connection)
        .await;
        let rows = port(rows)?;
        if rows.is_empty() {
            target_exists(&mut connection, target).await?;
        }
        rows.into_iter().map(credit).collect()
    }

    async fn person_credits(
        &self,
        person: PersonId,
        after: Option<PersonCreditKey>,
        count: usize,
    ) -> Result<Vec<PersonCredit>, AppError> {
        let mut connection = port(self.pool.acquire().await)?;
        let rows = sqlx::query_as!(
            PersonCreditRow,
            r#"
            SELECT c.role, w.id AS music_work_id, w.title, v.id AS "version_id?",
                v.catalog_number AS "catalog_number?", v.kind AS "kind?", v.language
            FROM credit c
            LEFT JOIN version v ON v.id = c.version_id
            JOIN music_work w ON w.id = coalesce(c.music_work_id, v.music_work_id)
            WHERE c.person_id = $1
                AND ($2::text IS NULL
                    OR (array_position($4::text[], c.role), c.target_id) > (array_position($4, $2), $3::uuid))
            ORDER BY array_position($4, c.role), c.target_id
            LIMIT $5
            "#,
            person.as_uuid(),
            after.map(|key| key.role.as_str()),
            after.map(|key| key.target),
            &role_order(),
            limit(count)?,
        )
        .fetch_all(&mut *connection)
        .await;
        let rows = port(rows)?;
        if rows.is_empty() {
            one(&mut *connection, person).await?;
        }
        rows.into_iter().map(person_credit).collect()
    }

    async fn insert_credit(
        &self,
        target: CreditTarget,
        role: CreditRole,
        person: PersonId,
        event: AuditEvent,
    ) -> Result<(), AppError> {
        let (work, version) = columns(target);
        let mut transaction = port(self.pool.begin().await)?;
        let added = sqlx::query!(
            "INSERT INTO credit (person_id, role, music_work_id, version_id) VALUES ($1, $2, $3, $4)
             ON CONFLICT DO NOTHING",
            person.as_uuid(),
            role.as_str(),
            work,
            version,
        )
        .execute(&mut *transaction)
        .await
        .map_err(|error| reference_error(&error))?;
        if added.rows_affected() == 0 {
            return Ok(());
        }
        port(audit::insert(&mut *transaction, event, Some(target.as_uuid())).await)?;
        port(transaction.commit().await)
    }

    async fn delete_credit(
        &self,
        target: CreditTarget,
        role: CreditRole,
        person: PersonId,
        event: AuditEvent,
    ) -> Result<(), AppError> {
        let mut transaction = port(self.pool.begin().await)?;
        let removed = sqlx::query!(
            "DELETE FROM credit WHERE person_id = $1 AND role = $2 AND target_id = $3",
            person.as_uuid(),
            role.as_str(),
            target.as_uuid(),
        )
        .execute(&mut *transaction)
        .await;
        if port(removed)?.rows_affected() == 0 {
            return Ok(());
        }
        port(audit::insert(&mut *transaction, event, Some(target.as_uuid())).await)?;
        port(transaction.commit().await)
    }
}

fn limit(count: usize) -> Result<i64, AppError> {
    i64::try_from(count).map_err(|error| AppError::Unexpected(error.to_string()))
}

/// The names of the roles in the order of the lists.
fn role_order() -> Vec<String> {
    CreditRole::ALL.map(|role| role.as_str().to_owned()).to_vec()
}

/// The values of the columns `music_work_id` and `version_id`.
const fn columns(target: CreditTarget) -> (Option<Uuid>, Option<Uuid>) {
    match target {
        CreditTarget::MusicWork(id) => (Some(id.as_uuid()), None),
        CreditTarget::Version(id) => (None, Some(id.as_uuid())),
    }
}

/// A credit of a person, a music work or a version that does not exist is `AppError::NotFound`.
fn reference_error(error: &sqlx::Error) -> AppError {
    match error.as_database_error() {
        Some(database) if database.is_foreign_key_violation() => AppError::NotFound,
        _ => to_app_error(error),
    }
}

async fn target_exists(connection: &mut PgConnection, target: CreditTarget) -> Result<(), AppError> {
    let (work, version) = columns(target);
    let exists = sqlx::query_scalar!(
        r#"SELECT EXISTS (SELECT 1 FROM music_work WHERE id = $1)
            OR EXISTS (SELECT 1 FROM version WHERE id = $2) AS "exists!""#,
        work,
        version,
    )
    .fetch_one(connection)
    .await;
    port(exists)?.then_some(()).ok_or(AppError::NotFound)
}

async fn one(executor: impl PgExecutor<'_>, id: PersonId) -> Result<Person, AppError> {
    let row = sqlx::query_as!(Row, "SELECT id, name, revision FROM person WHERE id = $1", id.as_uuid())
        .fetch_optional(executor)
        .await;
    person(&port(row)?.ok_or(AppError::NotFound)?)
}

fn person(row: &Row) -> Result<Person, AppError> {
    let invalid = |what: &str| AppError::Unexpected(format!("person {} has an invalid {what}", row.id));
    Ok(Person {
        id: PersonId::new(row.id),
        name: PersonName::parse(&row.name).map_err(|_| invalid("name"))?,
        revision: Revision(u32::try_from(row.revision).map_err(|_| invalid("revision"))?),
    })
}

fn role(name: &str) -> Result<CreditRole, AppError> {
    CreditRole::parse(name).ok_or_else(|| AppError::Unexpected(format!("a credit has the invalid role {name}")))
}

fn credit(row: CreditRow) -> Result<Credit, AppError> {
    Ok(Credit {
        role: role(&row.role)?,
        person: person(&Row {
            id: row.id,
            name: row.name,
            revision: row.revision,
        })?,
    })
}

fn person_credit(row: PersonCreditRow) -> Result<PersonCredit, AppError> {
    let invalid = |what: &str| {
        let work = row.music_work_id;
        AppError::Unexpected(format!("a credit of music work {work} has an invalid {what}"))
    };
    let version = match (row.version_id, row.catalog_number, row.kind) {
        (Some(id), Some(number), Some(kind)) => Some(CreditedVersion {
            id: VersionId::new(id),
            catalog_number: CatalogNumber::new(number.into()).map_err(|_| invalid("catalog number"))?,
            kind: VersionKind::parse(&kind).ok_or_else(|| invalid("kind"))?,
            language: row
                .language
                .map(|tag| Language::parse(&tag))
                .transpose()
                .map_err(|_| invalid("language"))?,
        }),
        _ => None,
    };
    Ok(PersonCredit {
        role: role(&row.role)?,
        work: MusicWorkId::new(row.music_work_id),
        title: WorkTitle::parse(&row.title).map_err(|_| invalid("title"))?,
        version,
    })
}

impl PersonRepository for PgPersonRepository {
    fn matching<'a>(&'a self, text: &'a PersonName, count: usize) -> PortFuture<'a, Vec<Person>> {
        Box::pin(self.suggest(text, count))
    }

    fn find(&self, id: PersonId) -> PortFuture<'_, Person> {
        Box::pin(one(&self.pool, id))
    }

    fn create<'a>(
        &'a self,
        name: &'a PersonName,
        key: Option<&'a IdempotencyKey>,
        event: AuditEvent,
    ) -> PortFuture<'a, Person> {
        Box::pin(self.insert(name, key, event))
    }

    fn update<'a>(
        &'a self,
        id: PersonId,
        revision: Revision,
        name: &'a PersonName,
        event: AuditEvent,
    ) -> PortFuture<'a, Person> {
        Box::pin(self.save(id, revision, name, event))
    }

    fn credits_of(&self, target: CreditTarget) -> PortFuture<'_, Vec<Credit>> {
        Box::pin(self.credits(target))
    }

    fn credits_by(
        &self,
        person: PersonId,
        after: Option<PersonCreditKey>,
        count: usize,
    ) -> PortFuture<'_, Vec<PersonCredit>> {
        Box::pin(self.person_credits(person, after, count))
    }

    fn add_credit(
        &self,
        target: CreditTarget,
        role: CreditRole,
        person: PersonId,
        event: AuditEvent,
    ) -> PortFuture<'_, ()> {
        Box::pin(self.insert_credit(target, role, person, event))
    }

    fn remove_credit(
        &self,
        target: CreditTarget,
        role: CreditRole,
        person: PersonId,
        event: AuditEvent,
    ) -> PortFuture<'_, ()> {
        Box::pin(self.delete_credit(target, role, person, event))
    }
}

#[cfg(test)]
mod tests;

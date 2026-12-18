package com.qfk.operations;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/** Permanent player profiles and match-free team sheets, used to build balanced teams. */
@RestController @RequestMapping("/api/operations")
@PreAuthorize("hasAnyRole('ADMIN','SUPER_ADMIN','ORGANIZER')")
public class TeamMakerController {
 private static final String LINE="GOALKEEPER|DEFENDER|MIDFIELDER|FORWARD";
 private static final String PROFILE="m.id,m.full_name,m.nickname,m.mobile,m.active,m.rating,m.primary_position,m.secondary_position,m.attack,m.defence,m.passing,m.fitness,m.can_play_goalkeeper,m.preferred_foot,m.player_notes";
 private final JdbcTemplate db;
 public TeamMakerController(JdbcTemplate db){this.db=db;}
 private List<Map<String,Object>> rows(String sql,Object...args){var result=db.queryForList(sql,args);for(var r:result)r.replaceAll((k,v)->v instanceof Timestamp t?t.toInstant().toString():v instanceof java.sql.Date d?d.toLocalDate().toString():v);return result;}
 private Map<String,Object> one(String sql,Object...args){var r=rows(sql,args);if(r.isEmpty())throw new IllegalArgumentException("Record not found");return r.getFirst();}

 // ---- Players ----
 @GetMapping("/players")
 public List<Map<String,Object>> players(){return rows("SELECT "+PROFILE+",(SELECT count(*) FROM team_sheet_players p WHERE p.member_id=m.id) AS team_sheets FROM members m ORDER BY m.active DESC,m.full_name");}

 public record PlayerInput(
  @NotBlank @Size(max=160) String fullName,@Size(max=80) String nickname,@Size(max=40) String mobile,
  @Pattern(regexp=LINE) String primaryPosition,@Pattern(regexp=LINE) String secondaryPosition,
  @Min(1) @Max(10) Integer rating,@Min(1) @Max(5) Integer attack,@Min(1) @Max(5) Integer defence,@Min(1) @Max(5) Integer passing,@Min(1) @Max(5) Integer fitness,
  boolean canPlayGoalkeeper,@Pattern(regexp="RIGHT|LEFT|BOTH") String preferredFoot,@Size(max=500) String notes,Boolean active){
  void check(){if(secondaryPosition!=null&&secondaryPosition.equals(primaryPosition))throw new IllegalArgumentException("Second preference must differ from the first");}
 }
 @PostMapping("/players")
 public Map<String,Object> createPlayer(@Valid @RequestBody PlayerInput r){
  r.check();
  return one("INSERT INTO members(full_name,nickname,mobile,joined_on,active,rating,primary_position,secondary_position,attack,defence,passing,fitness,can_play_goalkeeper,preferred_foot,player_notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING "+PROFILE.replace("m.",""),
   r.fullName().trim(),blank(r.nickname()),blank(r.mobile()),LocalDate.now(),r.active()==null||r.active(),r.rating(),r.primaryPosition(),r.secondaryPosition(),r.attack(),r.defence(),r.passing(),r.fitness(),r.canPlayGoalkeeper(),r.preferredFoot(),blank(r.notes()));
 }
 @PutMapping("/players/{id}")
 public Map<String,Object> updatePlayer(@PathVariable UUID id,@Valid @RequestBody PlayerInput r){
  r.check();
  return one("UPDATE members SET full_name=?,nickname=?,mobile=?,active=?,rating=?,primary_position=?,secondary_position=?,attack=?,defence=?,passing=?,fitness=?,can_play_goalkeeper=?,preferred_foot=?,player_notes=? WHERE id=? RETURNING "+PROFILE.replace("m.",""),
   r.fullName().trim(),blank(r.nickname()),blank(r.mobile()),r.active()==null||r.active(),r.rating(),r.primaryPosition(),r.secondaryPosition(),r.attack(),r.defence(),r.passing(),r.fitness(),r.canPlayGoalkeeper(),r.preferredFoot(),blank(r.notes()),id);
 }
 public record RatingInput(@Min(1) @Max(10) int rating){}
 @PutMapping("/players/{id}/rating")
 public void rate(@PathVariable UUID id,@Valid @RequestBody RatingInput r){if(db.update("UPDATE members SET rating=? WHERE id=?",r.rating(),id)!=1)throw new IllegalArgumentException("Record not found");}
 private static String blank(String v){return v==null||v.isBlank()?null:v.trim();}

 // ---- Team sheets ----
 @GetMapping("/team-sheets")
 public List<Map<String,Object>> sheets(){return rows("SELECT s.*,(SELECT count(*) FROM team_sheet_players p WHERE p.sheet_id=s.id) AS player_count FROM team_sheets s ORDER BY coalesce(s.played_on,s.created_at::date) DESC,s.created_at DESC");}

 public record SheetInput(@NotBlank @Size(max=120) String name,LocalDate playedOn,@Size(max=180) String venue,@NotNull @Size(min=1,max=60) List<@NotNull UUID> memberIds){}
 @PostMapping("/team-sheets") @Transactional
 public Map<String,Object> createSheet(@Valid @RequestBody SheetInput r,@AuthenticationPrincipal Jwt jwt){
  var sheet=one("INSERT INTO team_sheets(name,played_on,venue,created_by) VALUES(?,?,?,?) RETURNING *",r.name().trim(),r.playedOn(),blank(r.venue()),creator(jwt));
  setMembers((UUID)sheet.get("id"),r.memberIds());
  return sheet;
 }
 public record DetailsInput(@NotBlank @Size(max=120) String name,LocalDate playedOn,@Size(max=180) String venue,@NotNull @Size(min=1,max=60) List<@NotNull UUID> memberIds){}
 /** Rename the sheet or change who is available; players keep their places, new ones start unassigned. */
 @PutMapping("/team-sheets/{id}") @Transactional
 public void updateSheet(@PathVariable UUID id,@Valid @RequestBody DetailsInput r){
  if(db.update("UPDATE team_sheets SET name=?,played_on=?,venue=?,updated_at=now() WHERE id=?",r.name().trim(),r.playedOn(),blank(r.venue()),id)!=1)throw new IllegalArgumentException("Record not found");
  setMembers(id,r.memberIds());
 }
 private void setMembers(UUID sheet,List<UUID> ids){
  var unique=new LinkedHashSet<>(ids);
  if(unique.size()!=ids.size())throw new IllegalArgumentException("A player cannot appear twice");
  Integer found=db.queryForObject("SELECT count(*) FROM members WHERE id = ANY(?)",Integer.class,(Object)unique.toArray(UUID[]::new));
  if(found==null||found!=unique.size())throw new IllegalArgumentException("Choose players from the player list");
  db.update("DELETE FROM team_sheet_players WHERE sheet_id=? AND NOT (member_id = ANY(?))",sheet,(Object)unique.toArray(UUID[]::new));
  for(UUID m:unique)db.update("INSERT INTO team_sheet_players(sheet_id,member_id,side) VALUES(?,?,'UNASSIGNED') ON CONFLICT DO NOTHING",sheet,m);
 }
 private UUID creator(Jwt jwt){try{UUID id=UUID.fromString(jwt.getSubject());return Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM user_accounts WHERE id=?)",Boolean.class,id))?id:null;}catch(RuntimeException e){return null;}}

 @GetMapping("/team-sheets/{id}")
 public Map<String,Object> sheet(@PathVariable UUID id){
  return Map.of("sheet",one("SELECT * FROM team_sheets WHERE id=?",id),
   "players",rows("SELECT "+PROFILE+",p.side,p.position,p.starter,p.pitch_x,p.pitch_y,p.shirt_number FROM team_sheet_players p JOIN members m ON m.id=p.member_id WHERE p.sheet_id=? ORDER BY m.full_name",id));
 }

 public record LineupPlayer(@NotNull UUID memberId,@NotBlank @Pattern(regexp="HOME|AWAY|UNASSIGNED") String side,@NotBlank @Pattern(regexp=LINE+"|UTILITY") String position,boolean starter,
  @NotNull @DecimalMin("0") @DecimalMax("100") Double x,@NotNull @DecimalMin("0") @DecimalMax("100") Double y,@Min(1) @Max(99) Integer shirtNumber){}
 public record LineupInput(@Min(2) @Max(11) int starterLimit,@NotBlank @Size(max=80) String homeName,@NotBlank @Size(max=80) String awayName,
  @NotNull @Pattern(regexp="#[A-Fa-f0-9]{6}") String homeColor,@NotNull @Pattern(regexp="#[A-Fa-f0-9]{6}") String awayColor,
  @NotNull @Pattern(regexp="[1-9](-[1-9]){0,5}") String homeFormation,@NotNull @Pattern(regexp="[1-9](-[1-9]){0,5}") String awayFormation,
  @NotNull @Size(max=60) List<@Valid LineupPlayer> players){}
 @PutMapping("/team-sheets/{id}/lineup") @Transactional
 public void saveLineup(@PathVariable UUID id,@Valid @RequestBody LineupInput r){
  one("SELECT id FROM team_sheets WHERE id=? FOR UPDATE",id);
  for(String f:List.of(r.homeFormation(),r.awayFormation()))if(Arrays.stream(f.split("-")).mapToInt(Integer::parseInt).sum()!=r.starterLimit()-1)throw new IllegalArgumentException("Formation must match the team size, including one goalkeeper");
  Map<String,Integer> starters=new HashMap<>();Set<UUID> seen=new HashSet<>();
  for(var p:r.players()){
   if(!seen.add(p.memberId()))throw new IllegalArgumentException("A player cannot appear twice");
   if(p.starter()&&!p.side().equals("UNASSIGNED")&&starters.merge(p.side(),1,Integer::sum)>r.starterLimit())throw new IllegalArgumentException("Starter limit exceeded");
  }
  for(var p:r.players())
   if(db.update("UPDATE team_sheet_players SET side=?,position=?,starter=?,pitch_x=?,pitch_y=?,shirt_number=? WHERE sheet_id=? AND member_id=?",p.side(),p.position(),p.starter(),p.x(),p.y(),p.shirtNumber(),id,p.memberId())!=1)
    throw new IllegalArgumentException("Add the player to this team sheet first");
  db.update("UPDATE team_sheets SET starter_limit=?,home_name=?,away_name=?,home_color=?,away_color=?,home_formation=?,away_formation=?,updated_at=now() WHERE id=?",
   r.starterLimit(),r.homeName().trim(),r.awayName().trim(),r.homeColor(),r.awayColor(),r.homeFormation(),r.awayFormation(),id);
 }
 @DeleteMapping("/team-sheets/{id}")
 public void deleteSheet(@PathVariable UUID id){if(db.update("DELETE FROM team_sheets WHERE id=?",id)!=1)throw new IllegalArgumentException("Record not found");}
}
